<?php

declare(strict_types=1);

namespace Drupal\Tests\druxtjsorg\Unit;

use Drupal\druxtjsorg\HomeDemo;
use Drupal\Tests\UnitTestCase;
use PHPUnit\Framework\Attributes\CoversClass;
use PHPUnit\Framework\Attributes\Group;
use Symfony\Component\Yaml\Yaml;

/**
 * The browser demo takes the showcase's place on the front page.
 */
#[CoversClass(HomeDemo::class)]
#[Group('druxtjsorg')]
final class HomeDemoTest extends UnitTestCase {

  private const VERSIONS = [HomeDemo::DEMO => 'abc123'];

  /**
   * A front page as production has it: a hero, the showcase, the modules.
   *
   * @return array<int, array<string, mixed>>
   *   The component items.
   */
  private static function page(string $showcase = 'js.showcase'): array {
    return [
      ['uuid' => 'hero', 'component_id' => 'js.hero', 'component_version' => 'h1', 'inputs' => '{}'],
      [
        'uuid' => 'showcase',
        'component_id' => $showcase,
        'component_version' => 's1',
        'inputs' => json_encode([
          'heading' => 'Made with Druxt',
          'text' => 'Four reference apps.',
          'link_url' => '/examples',
          'link_text' => 'See them',
          'image_src' => '/images/console.png',
        ]),
      ],
      ['uuid' => 'modules', 'component_id' => 'js.modules', 'component_version' => 'm1', 'inputs' => '{}'],
    ];
  }

  /**
   * The demo goes where the showcase was, and nothing else moves.
   */
  public function testTheDemoReplacesTheShowcaseInPlace(): void {
    $items = HomeDemo::place(self::page(), self::VERSIONS, fn (): string => 'new');
    self::assertSame(['js.hero', HomeDemo::DEMO, 'js.modules'], array_column($items, 'component_id'));
    self::assertSame(['hero', 'new', 'modules'], array_column($items, 'uuid'));
    self::assertSame('abc123', $items[1]['component_version']);
  }

  /**
   * The editor's heading and button are kept; the screenshot's text is not.
   */
  public function testTheDemoKeepsTheHeadingAndTheButton(): void {
    $items = HomeDemo::place(self::page(), self::VERSIONS, fn (): string => 'new');
    $inputs = json_decode($items[1]['inputs'], TRUE);
    self::assertSame('Made with Druxt', $inputs['heading']);
    self::assertSame('/examples', $inputs['link_url']);
    self::assertSame('See them', $inputs['link_text']);
    self::assertSame(HomeDemo::inputs()['text'], $inputs['text']);
    self::assertSame('druxt/druxt-drupal-mock-umami', $inputs['repository']);
    self::assertSame('0.x', $inputs['branch']);
    self::assertArrayNotHasKey('image_src', $inputs);
  }

  /**
   * A button stored as a link field's value is kept as it was stored.
   */
  public function testALinkFieldValueIsKept(): void {
    $link = ['uri' => 'internal:/examples', 'options' => []];
    $page = self::page();
    $page[1]['inputs'] = json_encode(['link_url' => $link] + json_decode($page[1]['inputs'], TRUE));
    $inputs = json_decode(HomeDemo::place($page, self::VERSIONS, fn (): string => 'new')[1]['inputs'], TRUE);
    self::assertSame($link, $inputs['link_url']);
    // A value with no address is no link, and the demo's own is used.
    $page[1]['inputs'] = json_encode(['link_url' => ['options' => []]] + json_decode($page[1]['inputs'], TRUE));
    $inputs = json_decode(HomeDemo::place($page, self::VERSIONS, fn (): string => 'new')[1]['inputs'], TRUE);
    self::assertSame('/examples', $inputs['link_url']);
  }

  /**
   * A heading bound to a field of the page is kept as its source.
   */
  public function testABoundHeadingIsKept(): void {
    $bound = ['sourceType' => 'entity-field', 'expression' => 'ℹ︎␜entity:canvas_page␝title␞␟value'];
    $page = self::page();
    $page[1]['inputs'] = json_encode(['heading' => $bound] + json_decode($page[1]['inputs'], TRUE));
    $inputs = json_decode(HomeDemo::place($page, self::VERSIONS, fn (): string => 'new')[1]['inputs'], TRUE);
    self::assertSame($bound, $inputs['heading']);
    // An array that names no source is no input, and the demo's own is used.
    $page[1]['inputs'] = json_encode(['heading' => ['value' => 'x']] + json_decode($page[1]['inputs'], TRUE));
    $inputs = json_decode(HomeDemo::place($page, self::VERSIONS, fn (): string => 'new')[1]['inputs'], TRUE);
    self::assertSame('Built with Druxt', $inputs['heading']);
  }

  /**
   * A showcase whose button an editor removed gets a demo with no button.
   */
  public function testAnEmptiedButtonStaysEmpty(): void {
    foreach (['', NULL] as $label) {
      $page = self::page();
      $inputs = json_decode($page[1]['inputs'], TRUE);
      if ($label === NULL) {
        unset($inputs['link_text']);
      }
      else {
        $inputs['link_text'] = $label;
      }
      $page[1]['inputs'] = json_encode($inputs);
      $items = HomeDemo::place($page, self::VERSIONS, fn (): string => 'new');
      self::assertSame('', json_decode($items[1]['inputs'], TRUE)['link_text']);
    }
  }

  /**
   * A page still on this module's components is handled the same way.
   */
  public function testTheModulesOwnShowcaseIsReplacedToo(): void {
    $items = HomeDemo::place(self::page('sdc.druxtjsorg.showcase'), self::VERSIONS, fn (): string => 'new');
    self::assertSame(HomeDemo::DEMO, $items[1]['component_id']);
  }

  /**
   * Nothing happens twice, without the demo, or without a showcase.
   */
  public function testThereIsNothingToDoOtherwise(): void {
    $placed = HomeDemo::place(self::page(), self::VERSIONS, fn (): string => 'new');
    self::assertNull(HomeDemo::place($placed, self::VERSIONS, fn (): string => 'again'));
    self::assertNull(HomeDemo::place(self::page(), [], fn (): string => 'new'));
    $bare = [self::page()[0], self::page()[2]];
    self::assertNull(HomeDemo::place($bare, self::VERSIONS, fn (): string => 'new'));
  }

  /**
   * A showcase inside another component's slot is an editor's own layout.
   */
  public function testShowcaseInSlotIsLeftAlone(): void {
    $page = self::page();
    $page[1]['parent_uuid'] = 'hero';
    $page[1]['slot'] = 'content';
    self::assertNull(HomeDemo::place($page, self::VERSIONS, fn (): string => 'new'));
  }

  /**
   * A front page whose demo has the text and the link of an earlier release.
   *
   * @param array<string, mixed> $changed
   *   The inputs an editor changed. NULL takes an input away.
   *
   * @return array<int, array<string, mixed>>
   *   The component items.
   */
  private static function linked(array $changed = []): array {
    $inputs = array_filter($changed + [
      'heading' => 'Built with Druxt',
      'text' => 'The Umami demo is a whole Druxt site on a mock Drupal. Start it and it runs in this tab.',
      'detail' => 'The example apps page has more reference apps, each on the same Umami demo content.',
      'link_text' => 'Explore the example apps',
      'link_url' => '/how-to/example-apps',
      'repository' => 'druxt/druxt-drupal-mock-umami',
      'branch' => '0.x',
    ], fn ($value): bool => $value !== NULL);
    $page = self::page();
    $page[1] = [
      'uuid' => 'demo',
      'component_id' => HomeDemo::DEMO,
      'component_version' => 'v1',
      'inputs' => json_encode($inputs),
    ];
    return $page;
  }

  /**
   * The demo's inputs, read from the items a relink returned.
   *
   * @param array<int, array<string, mixed>>|null $items
   *   The items.
   *
   * @return array<string, mixed>
   *   The inputs, by prop.
   */
  private static function relinked(?array $items): array {
    self::assertNotNull($items);
    return json_decode($items[1]['inputs'], TRUE);
  }

  /**
   * The text and the link of an earlier release become this one's.
   */
  public function testTheEarlierTextAndLinkBecomeTheExamples(): void {
    $page = self::linked();
    $items = HomeDemo::relink($page);
    self::assertSame(HomeDemo::inputs(), self::relinked($items));
    self::assertSame('There are more examples to run, from Drupal CMS sites to a plain Vue app.', self::relinked($items)['detail']);
    self::assertSame('See all the examples', self::relinked($items)['link_text']);
    self::assertSame('/examples', self::relinked($items)['link_url']);
    // Only the demo's inputs change: not its place, its version or its UUID.
    $items[1]['inputs'] = $page[1]['inputs'];
    self::assertSame($page, $items);
    // Nor does a second run change anything.
    self::assertNull(HomeDemo::relink(HomeDemo::relink($page)));
  }

  /**
   * An input an editor changed stays, and the others still change.
   */
  public function testAnInputAnEditorChangedStays(): void {
    $bound = ['sourceType' => 'entity-field', 'expression' => 'ℹ︎␜entity:canvas_page␝title␞␟value'];
    foreach ([
      ['detail', 'Read on.'],
      ['detail', ''],
      ['detail', $bound],
      ['link_text', 'Explore the example apps!'],
      ['link_text', ''],
      ['link_url', '/how-to/example-apps#list'],
      ['link_url', 'https://example.org/how-to/example-apps'],
      ['link_url', ['uri' => '/modules', 'options' => []]],
      ['link_url', ['uri' => '/how-to/example-apps', 'options' => ['query' => ['from' => 'home']]]],
      ['link_url', ['options' => []]],
      ['heading', 'Made with Druxt'],
    ] as [$prop, $value]) {
      $inputs = self::relinked(HomeDemo::relink(self::linked([$prop => $value])));
      self::assertSame([$prop => $value] + HomeDemo::inputs(), [$prop => $inputs[$prop]] + $inputs, "$prop is kept");
    }
    // An input that is not stored is not added.
    self::assertArrayNotHasKey('detail', self::relinked(HomeDemo::relink(self::linked(['detail' => NULL]))));
    // With all three changed, there is nothing to do.
    self::assertNull(HomeDemo::relink(self::linked([
      'detail' => 'Read on.',
      'link_text' => 'More',
      'link_url' => '/modules',
    ])));
  }

  /**
   * A link stored as a link field's value changes its address alone.
   */
  public function testLinkFieldValueIsRelinked(): void {
    foreach ([
      [['uri' => '/how-to/example-apps', 'options' => []], ['uri' => '/examples', 'options' => []]],
      [['uri' => '/how-to/example-apps'], ['uri' => '/examples']],
      // The link field's own way to write a path of the site.
      [['uri' => 'internal:/how-to/example-apps', 'options' => []], ['uri' => 'internal:/examples', 'options' => []]],
    ] as [$was, $is]) {
      self::assertSame($is, self::relinked(HomeDemo::relink(self::linked(['link_url' => $was])))['link_url']);
    }
  }

  /**
   * A page without the demo, or with inputs that do not read, is left alone.
   */
  public function testThereIsNothingToRelinkOtherwise(): void {
    self::assertNull(HomeDemo::relink([]));
    self::assertNull(HomeDemo::relink(self::page()));
    $page = self::linked();
    $page[1]['inputs'] = 'not JSON';
    self::assertNull(HomeDemo::relink($page));
    unset($page[1]['inputs']);
    self::assertNull(HomeDemo::relink($page));
  }

  /**
   * A showcase's button from an earlier release goes to the examples too.
   */
  public function testTheDemoThatTookTheShowcasesPlaceIsRelinked(): void {
    $page = self::page();
    $page[1]['inputs'] = json_encode([
      'link_text' => 'Explore the example apps',
      'link_url' => '/how-to/example-apps',
    ] + json_decode($page[1]['inputs'], TRUE));
    $placed = HomeDemo::place($page, self::VERSIONS, fn (): string => 'new');
    $inputs = self::relinked(HomeDemo::relink($placed));
    self::assertSame('See all the examples', $inputs['link_text']);
    self::assertSame('/examples', $inputs['link_url']);
  }

  /**
   * The demo's inputs are the props its component declares.
   */
  public function testTheInputsAreTheComponentsProps(): void {
    $config = file_get_contents(dirname(__DIR__, 7) . '/config/sync/canvas.js_component.try-demo.yml');
    foreach (array_keys(HomeDemo::inputs()) as $prop) {
      self::assertMatchesRegularExpression("/^  $prop:\$/m", $config, $prop);
    }
  }

  /**
   * The demo's inputs are the examples its component gives an editor.
   */
  public function testTheInputsAreTheComponentsExamples(): void {
    $config = Yaml::parseFile(dirname(__DIR__, 7) . '/config/sync/canvas.js_component.try-demo.yml');
    foreach (HomeDemo::inputs() as $prop => $value) {
      self::assertSame([$value], $config['props'][$prop]['examples'], $prop);
    }
  }

}
