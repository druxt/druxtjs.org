<?php

declare(strict_types=1);

namespace Drupal\Tests\druxtjsorg\Kernel;

use Drupal\canvas\AutoSave\AutoSaveManager;
use Drupal\canvas\Entity\Component;
use Drupal\canvas\Entity\JavaScriptComponent;
use Drupal\canvas\Entity\Page;
use Drupal\druxtjsorg\HomeDemo;
use Drupal\KernelTests\KernelTestBase;
use Drupal\Tests\user\Traits\UserCreationTrait;
use Drupal\workspaces\Entity\Workspace;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;
use Symfony\Component\Yaml\Yaml;

/**
 * A release sends the front page's demo section to the examples.
 */
#[Group('druxtjsorg')]
#[RunTestsInSeparateProcesses]
final class HomeExamplesLinkDeployTest extends KernelTestBase {

  use UserCreationTrait;

  /**
   * What production's front page has stored for the section.
   */
  private const STORED = [
    'heading' => 'Built with Druxt',
    'text' => 'The Umami demo is a whole Druxt site on a mock Drupal. Start it and it runs in this tab.',
    'detail' => 'The example apps page has more reference apps, each on the same Umami demo content.',
    'link_text' => 'Explore the example apps',
    'link_url' => '/how-to/example-apps',
    'repository' => 'druxt/druxt-drupal-mock-umami',
    'branch' => '0.x',
  ];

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
    $this->installEntitySchema('media');
    $this->installEntitySchema('file');
    $this->installSchema('user', ['users_data']);
    $this->installSchema('workspaces', ['workspace_association', 'workspace_association_revision']);
    $this->installConfig(['system', 'canvas']);
    $this->container->get('module_handler')->loadInclude('druxtjsorg', 'php', 'druxtjsorg.deploy');
    // Stuart's account is the second one, as on the site.
    $this->createUser();
    $this->createUser();
  }

  /**
   * Installs the Browser demo's component, as the site's configuration has it.
   */
  private function installDemo(): void {
    $config = Yaml::parseFile(dirname(__DIR__, 7) . '/config/sync/canvas.js_component.try-demo.yml');
    JavaScriptComponent::create($config)->save();
  }

  /**
   * Creates the front page with the demo on it.
   *
   * @param array<string, mixed> $inputs
   *   The demo's stored inputs.
   */
  private function createHome(array $inputs = self::STORED): Page {
    $page = Page::create([
      'title' => 'Home',
      'status' => 1,
      'path' => ['alias' => HomeDemo::ALIAS],
      'components' => [
        [
          'uuid' => '6b8f4f0e-6d0c-4a6b-9a53-1f1f6f0f2c11',
          'component_id' => HomeDemo::DEMO,
          'component_version' => Component::load(HomeDemo::DEMO)->getActiveVersion(),
          'inputs' => json_encode($inputs),
        ],
      ],
    ]);
    $page->save();
    return $page;
  }

  /**
   * The front page, as the database has it.
   */
  private function home(Page $page): Page {
    $storage = $this->container->get('entity_type.manager')->getStorage('canvas_page');
    $storage->resetCache();
    return $storage->load($page->id());
  }

  /**
   * The inputs the front page has stored.
   *
   * @return array<string, mixed>
   *   The inputs, by prop.
   */
  private function stored(Page $page): array {
    return json_decode($this->home($page)->get('components')->first()->getValue()['inputs'], TRUE);
  }

  /**
   * The section gets the new text and link once, as Stuart's revision.
   */
  public function testTheSectionGoesToTheExamplesOnce(): void {
    $this->installDemo();
    $page = $this->createHome();
    $first = $this->home($page)->getRevisionId();

    self::assertStringContainsString('goes to the examples', druxtjsorg_deploy_home_examples_link());
    self::assertEquals(HomeDemo::inputs(), $this->stored($page));
    $second = $this->home($page);
    self::assertNotSame($first, $second->getRevisionId());
    self::assertSame('2', (string) $second->getRevisionUserId());
    self::assertTrue($second->isPublished());

    self::assertStringContainsString('nothing', druxtjsorg_deploy_home_examples_link());
    self::assertSame($second->getRevisionId(), $this->home($page)->getRevisionId());
  }

  /**
   * An editor's own text stays.
   */
  public function testAnEditorsTextStays(): void {
    $this->installDemo();
    $page = $this->createHome(['detail' => 'Read on.'] + self::STORED);
    druxtjsorg_deploy_home_examples_link();
    self::assertEquals(['detail' => 'Read on.'] + HomeDemo::inputs(), $this->stored($page));
  }

  /**
   * A draft in Canvas that is not published keeps the page as it is.
   */
  public function testAnUnpublishedDraftIsLeftAlone(): void {
    $this->installDemo();
    $page = $this->createHome();
    $draft = $this->home($page);
    $draft->set('title', 'Home, edited');
    $this->container->get(AutoSaveManager::class)->saveEntity($draft);

    self::assertStringContainsString('not published', druxtjsorg_deploy_home_examples_link());
    self::assertEquals(self::STORED, $this->stored($page));
    self::assertFalse($this->container->get(AutoSaveManager::class)->getAutoSaveEntity($this->home($page))->isEmpty());
  }

  /**
   * A page a workspace is editing changes there, and not on the live site.
   */
  public function testPageInWorkspaceIsChangedThere(): void {
    $this->installDemo();
    $page = $this->createHome();
    $stage = Workspace::create(['id' => 'stage', 'label' => 'Stage']);
    $stage->save();
    $manager = $this->container->get('workspaces.manager');
    $manager->executeInWorkspace($stage->id(), function () use ($page): void {
      $this->home($page)->set('title', 'Home, staged')->save();
    });

    self::assertStringContainsString('Changed inside the workspace editing the page', druxtjsorg_deploy_home_examples_link());
    self::assertEquals(self::STORED, $this->stored($page), 'the live page follows the publish');
    $manager->executeInWorkspace($stage->id(), function () use ($page): void {
      self::assertEquals(HomeDemo::inputs(), $this->stored($page));
      self::assertSame('Home, staged', $this->home($page)->label());
    });
    self::assertStringContainsString('nothing was changed', druxtjsorg_deploy_home_examples_link());
  }

  /**
   * A site without the component, or without the page, is left as it is.
   */
  public function testSiteWithoutThePageIsLeftAlone(): void {
    self::assertStringContainsString('not installed', druxtjsorg_deploy_home_examples_link());
    $this->installDemo();
    self::assertStringContainsString('No Canvas page is at /home', druxtjsorg_deploy_home_examples_link());
  }

}
