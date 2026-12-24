<?php

declare(strict_types=1);

namespace Drupal\Tests\druxtjsorg\Unit;

use Drupal\druxtjsorg\SitePages;
use Drupal\Tests\UnitTestCase;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;

/**
 * The Canvas pages a rollout creates are ones Canvas will take.
 */
#[CoversClass(SitePages::class)]
#[Group('druxtjsorg')]
final class SitePagesTest extends UnitTestCase {

  /**
   * Every page is built from the site's own components alone.
   */
  public function testEachPageIsBuiltFromTheSitesComponents(): void {
    $pages = SitePages::pages();
    self::assertSame(['/mcp', '/playground', '/examples'], array_keys($pages));
    foreach ($pages as $alias => $page) {
      self::assertNotSame('', $page['title'], $alias);
      self::assertNotSame('', $page['description'], $alias);
      foreach ($page['components'] as [$id]) {
        self::assertStringStartsWith('js.', $id, $alias);
      }
    }
  }

  /**
   * Canvas's text format has no headings and no inline code.
   */
  public function testFormattedTextKeepsToWhatCanvasAllows(): void {
    foreach (SitePages::pages() as $alias => $page) {
      foreach ($page['components'] as [$id, $inputs]) {
        // The examples list's text is plain, and has no format.
        if (!is_array($inputs['text'] ?? NULL)) {
          continue;
        }
        self::assertSame('canvas_html_block', $inputs['text']['format'], "$alias $id");
        $allowed = ['p', 'ul', 'ol', 'li', 'a', 'strong', 'em'];
        self::assertSame($inputs['text']['value'], strip_tags($inputs['text']['value'], $allowed), "$alias $id");
      }
    }
  }

  /**
   * Items carry each component's installed version and its inputs as JSON.
   */
  public function testItemsNameTheInstalledVersionOfEachComponent(): void {
    $count = 0;
    $uuid = function () use (&$count): string {
      return 'uuid-' . ++$count;
    };
    $components = [['js.page-header', ['heading' => 'A/B']], ['js.playground', []]];
    $versions = ['js.page-header' => 'v1', 'js.playground' => 'v2'];
    self::assertSame([
      [
        'uuid' => 'uuid-1',
        'component_id' => 'js.page-header',
        'component_version' => 'v1',
        'inputs' => '{"heading":"A/B"}',
      ],
      [
        'uuid' => 'uuid-2',
        'component_id' => 'js.playground',
        'component_version' => 'v2',
        'inputs' => '[]',
      ],
    ], SitePages::items($components, $versions, $uuid));
  }

  /**
   * A page that needs a component the site has not installed is not built.
   */
  public function testPageWithMissingComponentIsNotBuilt(): void {
    self::assertNull(SitePages::items([['js.playground', []]], ['js.page-header' => 'v1'], fn (): string => 'x'));
  }

  /**
   * A page is created published, as its owner's, and with no layout.
   *
   * The pages production has were created before a Canvas page had a layout,
   * and the frontend draws each as it always did. A site that creates them
   * now gets the same pages, so each states that it has none: left out, the
   * field's default would make it a landing page.
   */
  public function testAPageIsCreatedWithNoLayout(): void {
    $items = [['uuid' => 'uuid-1', 'component_id' => 'js.playground', 'component_version' => 'v2', 'inputs' => '[]']];
    foreach (array_diff_key(SitePages::pages(), ['/examples' => TRUE]) as $alias => $definition) {
      $values = SitePages::values($definition, $items, 2);
      self::assertSame($definition['title'], $values['title'], $alias);
      self::assertSame($definition['description'], $values['description'], $alias);
      self::assertSame($items, $values['components'], $alias);
      self::assertSame(2, $values['owner'], $alias);
      self::assertSame(1, $values['status'], $alias);
      self::assertArrayHasKey('layout', $values, $alias);
      self::assertNull($values['layout'], $alias);
    }
  }

  /**
   * The examples page is the examples list, as a landing page.
   */
  public function testTheExamplesPageIsTheListOnLandingLayout(): void {
    $definition = SitePages::pages()['/examples'];
    self::assertSame([
      ['js.examples', [
        'heading' => 'Run an example',
        'text' => 'Each example is a Druxt app on a mock Drupal. Run one in this tab, or open its code.',
      ],
      ],
    ], $definition['components']);
    self::assertSame('landing', SitePages::values($definition, [], 2)['layout']);
    self::assertSame(1, SitePages::values($definition, [], 2)['status']);
  }

}
