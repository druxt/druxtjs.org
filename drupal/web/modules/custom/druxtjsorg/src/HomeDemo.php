<?php

declare(strict_types=1);

namespace Drupal\druxtjsorg;

/**
 * Puts the browser demo on the front page, where the showcase was.
 *
 * The showcase section showed a screenshot of an example app. The browser
 * demo runs one in the page, under the same heading and with the same
 * button, so it takes the showcase's place and its inputs.
 */
final class HomeDemo {

  /**
   * The path of the Canvas page the frontend serves as the front page.
   */
  public const ALIAS = '/home';

  /**
   * The browser demo, as Canvas names it.
   */
  public const DEMO = 'js.try-demo';

  /**
   * The showcase, as the site's component and as this module's.
   */
  private const SHOWCASE = ['js.showcase', 'sdc.druxtjsorg.showcase'];

  /**
   * The inputs the demo takes from the showcase it replaces.
   */
  private const KEPT = ['heading', 'link_text', 'link_url'];

  /**
   * The demo's own inputs: its text, and the repository StackBlitz runs.
   *
   * @return array<string, string>
   *   The inputs, by prop.
   */
  public static function inputs(): array {
    return [
      'heading' => 'Built with Druxt',
      'text' => 'The Umami demo is a whole Druxt site on a mock Drupal. Start it and it runs in this tab.',
      'detail' => 'The example apps page has more reference apps, each on the same Umami demo content.',
      'link_text' => 'Explore the example apps',
      'link_url' => '/how-to/example-apps',
      'repository' => 'druxt/druxt-drupal-mock-umami',
      'branch' => '0.x',
    ];
  }

  /**
   * Replaces a page's showcase with the browser demo.
   *
   * The demo goes where the showcase was, at the top level of the page, and
   * keeps the heading and the button an editor gave the showcase.
   *
   * @param array<int, array<string, mixed>> $items
   *   The page's component items.
   * @param array<string, string> $versions
   *   The active version of each of the site's components, by its ID.
   * @param callable $uuid
   *   Makes the demo's UUID.
   *
   * @return array<int, array<string, mixed>>|null
   *   The items, or NULL when there is nothing to do: the demo is not
   *   installed, the page has it already, or the page has no showcase.
   */
  public static function place(array $items, array $versions, callable $uuid): ?array {
    if (!isset($versions[self::DEMO])) {
      return NULL;
    }
    $ids = array_map(fn (array $item): string => (string) ($item['component_id'] ?? ''), $items);
    if (in_array(self::DEMO, $ids, TRUE)) {
      return NULL;
    }
    foreach ($items as $delta => $item) {
      if (!in_array($ids[$delta], self::SHOWCASE, TRUE) || !empty($item['parent_uuid'])) {
        continue;
      }
      $was = is_string($item['inputs'] ?? NULL) ? json_decode($item['inputs'], TRUE) : ($item['inputs'] ?? []);
      $inputs = self::inputs();
      foreach (self::KEPT as $prop) {
        $value = is_array($was) ? ($was[$prop] ?? NULL) : NULL;
        // Canvas stores a link as its address or as the link field's own
        // value, an address under `uri` with its options. Either is kept as
        // it was stored.
        $link = $prop === 'link_url' && is_array($value) && is_string($value['uri'] ?? NULL) && $value['uri'] !== '';
        // An input bound to a field of the page, such as its title, is
        // stored as its source and not as text. It is kept as it was stored.
        $bound = is_array($value) && is_string($value['sourceType'] ?? NULL) && $value['sourceType'] !== '';
        if ((is_string($value) && $value !== '') || $link || $bound) {
          $inputs[$prop] = $value;
        }
      }
      // The showcase drew no button without a label, so the demo has none
      // either.
      if (is_array($was) && ($was['link_text'] ?? '') === '') {
        $inputs['link_text'] = '';
      }
      $items[$delta] = [
        'uuid' => $uuid(),
        'component_id' => self::DEMO,
        'component_version' => $versions[self::DEMO],
        'inputs' => json_encode($inputs, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
      ];
      return $items;
    }
    return NULL;
  }

}
