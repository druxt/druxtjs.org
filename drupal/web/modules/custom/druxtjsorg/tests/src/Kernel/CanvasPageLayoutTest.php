<?php

declare(strict_types=1);

namespace Drupal\Tests\druxtjsorg\Kernel;

use Drupal\canvas\Entity\Page;
use Drupal\Core\Entity\Entity\EntityFormDisplay;
use Drupal\druxtjsorg\Hook\CanvasPageLayoutHooks;
use Drupal\KernelTests\KernelTestBase;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;

/**
 * A Canvas page has a Layout an editor chooses, on old databases too.
 */
#[CoversClass(CanvasPageLayoutHooks::class)]
#[Group('druxtjsorg')]
#[RunTestsInSeparateProcesses]
final class CanvasPageLayoutTest extends KernelTestBase {

  /**
   * {@inheritdoc}
   */
  protected static $modules = [
    'system',
    'user',
    'field',
    'file',
    'image',
    'node',
    'serialization',
    'jsonapi',
    'jsonapi_hypermedia',
    'entity_reference_revisions',
    'paragraphs',
    'options',
    'workspaces',
    'workspaces_ui',
    'wse',
    'consumers',
    'jsonapi_node_preview',
    'consumer_node_preview',
    // Canvas and what it depends on.
    'block',
    'editor',
    'ckeditor5',
    'filter',
    'text',
    'datetime',
    'link',
    'media',
    'media_library',
    'path',
    'path_alias',
    'views',
    'canvas',
    'druxtjsorg',
  ];

  /**
   * {@inheritdoc}
   */
  protected function setUp(): void {
    parent::setUp();
    $this->installEntitySchema('user');
    $this->installEntitySchema('workspace');
    $this->installEntitySchema('path_alias');
    $this->installEntitySchema('canvas_page');
  }

  /**
   * The field is a choice of two layouts, kept with each revision.
   */
  public function testTheFieldIsAChoiceOfTwoLayouts(): void {
    $definition = $this->container->get('entity_field.manager')->getBaseFieldDefinitions('canvas_page')['layout'] ?? NULL;
    self::assertNotNull($definition, 'a Canvas page has a layout field');
    self::assertSame('list_string', $definition->getType());
    self::assertSame('Layout', (string) $definition->getLabel());
    self::assertSame('druxtjsorg', $definition->getProvider());
    self::assertSame(
      ['landing' => 'Landing', 'documentation' => 'Documentation'],
      array_map('strval', options_allowed_values($definition->getFieldStorageDefinition())),
    );
    // A draft and a workspace hold revisions, so the choice is each one's own.
    self::assertTrue($definition->isRevisionable());
    // The layout is the page's, in every language.
    self::assertFalse($definition->isTranslatable());
    self::assertFalse($definition->isRequired());
    self::assertStringContainsString('table of contents', (string) $definition->getDescription());
  }

  /**
   * A new page is a landing page, and one created with no layout has none.
   */
  public function testANewPageStartsAsALandingPage(): void {
    self::assertSame('landing', Page::create(['title' => 'New'])->get('layout')->value);
    // A page the site builds states that it has none, as the pages from
    // before the field have none.
    self::assertTrue(Page::create(['title' => 'Built', 'layout' => NULL])->get('layout')->isEmpty());
  }

  /**
   * Only the two layouts validate.
   */
  public function testAnotherValueDoesNotValidate(): void {
    $page = Page::create(['title' => 'Page', 'layout' => 'documentation']);
    self::assertCount(0, $page->validate()->getByField('layout'));
    $page->set('layout', 'sideways');
    self::assertCount(1, $page->validate()->getByField('layout'));
  }

  /**
   * Each revision keeps the layout it was saved with.
   */
  public function testARevisionKeepsItsLayout(): void {
    $storage = $this->container->get('entity_type.manager')->getStorage('canvas_page');
    $page = Page::create(['title' => 'Page', 'layout' => 'documentation']);
    $page->save();
    $first = $page->getRevisionId();
    $page->setNewRevision(TRUE);
    $page->set('layout', 'landing');
    $page->save();
    self::assertNotSame($first, $page->getRevisionId());
    $storage->resetCache();
    self::assertSame('documentation', $storage->loadRevision($first)->get('layout')->value);
    self::assertSame('landing', $storage->load($page->id())->get('layout')->value);
  }

  /**
   * Canvas builds its page settings from the form display, with no stored one.
   */
  public function testTheFormShowsASelectBesideThePageTemplate(): void {
    $page = Page::create(['title' => 'Page']);
    $display = EntityFormDisplay::collectRenderDisplay($page, 'default');
    $layout = $display->getComponent('layout');
    self::assertNotNull($layout, 'the layout is on the form');
    self::assertSame('options_select', $layout['type']);
    // Canvas's form puts the page template in a section at weight 35, and
    // the URL alias above it at 30.
    self::assertGreaterThan(30, $layout['weight']);
    self::assertLessThan(35, $layout['weight']);
  }

  /**
   * A database from before the field gets its storage from the deploy hook.
   */
  public function testTheDeployHookInstallsTheFieldOnAnExistingDatabase(): void {
    $this->container->get('module_handler')->loadInclude('druxtjsorg', 'php', 'druxtjsorg.deploy');
    $manager = $this->container->get('entity.definition_update_manager');
    $schema = $this->container->get('database')->schema();
    // A fresh install has the field with the entity.
    self::assertTrue($schema->fieldExists('canvas_page_field_data', 'layout'), 'a fresh install has the column');
    self::assertTrue($schema->fieldExists('canvas_page_field_revision', 'layout'));
    self::assertStringStartsWith('The Canvas page layout field was already', druxtjsorg_deploy_canvas_page_layout());

    // A database from before the field, with a page in it.
    $manager->uninstallFieldStorageDefinition($manager->getFieldStorageDefinition('layout', 'canvas_page'));
    self::assertFalse($schema->fieldExists('canvas_page_field_data', 'layout'));
    self::assertNotEmpty($manager->getChangeSummary()['canvas_page'] ?? [], 'core sees the field as missing');
    $existing = Page::create(['title' => 'Existing']);
    $existing->save();

    self::assertStringStartsWith('Installed', druxtjsorg_deploy_canvas_page_layout());
    self::assertTrue($schema->fieldExists('canvas_page_field_data', 'layout'));
    self::assertTrue($schema->fieldExists('canvas_page_field_revision', 'layout'));
    self::assertEmpty($manager->getChangeSummary()['canvas_page'] ?? []);

    // The page from before has no layout, at its revision as well.
    $storage = $this->container->get('entity_type.manager')->getStorage('canvas_page');
    $storage->resetCache();
    $loaded = $storage->load($existing->id());
    self::assertTrue($loaded->get('layout')->isEmpty(), 'an existing page has no layout');
    self::assertTrue($storage->loadRevision($loaded->getRevisionId())->get('layout')->isEmpty());
    // It keeps none through a save that does not choose one.
    $loaded->setNewRevision(TRUE);
    $loaded->set('title', 'Existing, edited');
    $loaded->save();
    $storage->resetCache();
    self::assertTrue($storage->load($existing->id())->get('layout')->isEmpty());

    // A page created from now on is a landing page, and it is stored.
    $new = Page::create(['title' => 'New']);
    $new->save();
    $storage->resetCache();
    self::assertSame('landing', $storage->load($new->id())->get('layout')->value);

    // Running again changes nothing.
    self::assertStringStartsWith('The Canvas page layout field was already', druxtjsorg_deploy_canvas_page_layout());
  }

}
