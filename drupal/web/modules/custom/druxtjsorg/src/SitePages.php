<?php

declare(strict_types=1);

namespace Drupal\druxtjsorg;

/**
 * The Canvas pages the site depends on, as a rollout first creates them.
 *
 * The frontend serves these paths from Drupal alone, so a release that
 * moves a page to Canvas has to bring the page with it. Each is built from
 * the site's own components. From then on the page is an editor's: a
 * rollout never changes one that exists.
 */
final class SitePages {

  /**
   * The text format Canvas gives a formatted text input.
   */
  private const FORMAT = 'canvas_html_block';

  /**
   * The documentation pages the Canvas pages replaced, by path alias.
   *
   * The UUID of the page that held the path before its Canvas page took it,
   * which is the same on every environment whose content came from
   * production.
   */
  public const REPLACES = [
    '/mcp' => '7892f042-ac62-4564-99c3-932d693637e0',
  ];

  /**
   * Returns the pages, by path alias.
   *
   * @return array<string, array{title: string, description: string, layout?: string, components: array<int, array{0: string, 1: array<string, mixed>}>}>
   *   Each page's title, description and components, a component being its
   *   ID and its inputs. A page with a layout states it.
   */
  public static function pages(): array {
    $mcp = 'A read-only server your coding agent can search and read, so it answers from these docs instead of from memory.';
    $playground = "Pick a Druxt component and render it against a Drupal: this site's, the Umami demo, your own, or one of four Drupal sites mocked in your browser. Its props are the controls and its examples are presets.";
    return [
      '/mcp' => [
        'title' => 'Give your AI tool the Druxt docs',
        'description' => $mcp,
        'components' => [
          ['js.page-header', ['heading' => 'Give your AI tool the Druxt docs', 'lead' => $mcp]],
          ['js.prose', [
            'heading' => 'Search and read the docs from your agent',
            'text' => self::html(
              '<p>The Druxt MCP server lets your coding agent look up the Druxt docs while it works, so it uses the current guides and API reference instead of what it remembers. <a href="https://modelcontextprotocol.io">MCP</a> is the open standard AI tools use to connect to services like this.</p>',
              '<p>Your agent gets three tools:</p>',
              '<ul><li><strong>search_docs</strong> finds pages across the guides and API reference.</li><li><strong>get_doc</strong> reads one page as markdown.</li><li><strong>list_docs</strong> lists the pages, optionally for one section.</li></ul>',
              "<p>It's read-only and doesn't need an account. It can't see your Drupal site or change anything.</p>",
            ),
          ],
          ],
          ['js.prose', ['heading' => 'Set it up', 'text' => self::html('<p>Add the server to your AI client.</p>')]],
          ['js.mcp-install', []],
          ['js.prose', [
            'heading' => 'Use it',
            'text' => self::html(
              '<p>Ask your agent about Druxt as you normally would. To make it use the docs, say so: "Check the Druxt docs".</p>',
              '<ul><li>How do I proxy the Drupal backend through Nuxt?</li><li>What do I need to change to upgrade to Druxt 0.25?</li><li>Set up a Druxt site with Drupal 11.</li></ul>',
            ),
          ],
          ],
        ],
      ],
      '/playground' => [
        'title' => 'Live component playground',
        'description' => 'Render every Druxt component live against a Drupal backend, change its props, read the requests it makes, and copy the markup.',
        'components' => [
          ['js.page-header', ['heading' => 'Live component playground', 'lead' => $playground]],
          ['js.playground', []],
          ['js.prose', [
            'text' => self::html(
              '<p>Every change re-renders the component above. The requests list shows what it asked Drupal for, and the markup line is what you copy into your own site. Components marked as rendered by a parent, or as shipped wrappers, appear inside the component that owns them.</p>',
              '<p>The mocked sites need no Drupal at all. <a href="https://github.com/Decipher/decoupled-drupal-mock">Decoupled Drupal Mock</a> replays JSON:API, Decoupled Router and menu responses recorded from Drupal\'s Umami demo and from Drupal CMS\'s Dashi, Haven and Mercury site templates, and answers the component\'s requests inside the page, so no request reaches a Drupal. A mock holds only what was recorded, so a component that needs more is greyed out.</p>',
              '<p>To use your own Drupal, choose it in the backend list and paste its origin. The browser talks to it directly, as an anonymous visitor, so it has to serve JSON:API and allow this origin with CORS in its services.yml. DruxtRouter needs Decoupled Router, DruxtMenu needs JSON:API Menu Items and DruxtView needs JSON:API Views. What your Drupal lacks greys out the components that need it. Nothing you paste is stored and the page only reads, but a site that is not meant to be public does not belong on this page.</p>',
              '<p>What renders depends on the wrapper components in front of the backend. This site ships wrappers for its own pages, blocks, menus and views, so its content comes out themed. The Umami demo, the mocks and your own Drupal render through Druxt\'s default output, which is plain on purpose: a list of fields for an entity, or a plain list for a menu. That is the starting point a wrapper component builds on. <a href="/how-to/theming">Theming</a> shows how.</p>',
            ),
          ],
          ],
        ],
      ],
      '/examples' => [
        'title' => 'Examples',
        'description' => 'Druxt example apps, from Drupal CMS sites to a plain Vue app. Run one in your browser, or open its code.',
        'layout' => 'landing',
        'components' => [
          ['js.examples', [
            'heading' => 'Run an example',
            'text' => 'Each example is a Druxt app on a mock Drupal. Run one in this tab, or open its code.',
          ],
          ],
        ],
      ],
    ];
  }

  /**
   * Builds a page's component items, as its components field stores them.
   *
   * @param array<int, array{0: string, 1: array<string, mixed>}> $components
   *   The page's components, each its ID and its inputs.
   * @param array<string, string> $versions
   *   The active version of each of the site's components, by its ID.
   * @param callable(): string $uuid
   *   Gives each item its UUID.
   *
   * @return array<int, array<string, string>>|null
   *   The items, or NULL when a component the page needs is not installed.
   */
  public static function items(array $components, array $versions, callable $uuid): ?array {
    $items = [];
    foreach ($components as [$id, $inputs]) {
      if (!isset($versions[$id])) {
        return NULL;
      }
      $items[] = [
        'uuid' => $uuid(),
        'component_id' => $id,
        'component_version' => $versions[$id],
        'inputs' => json_encode($inputs, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
      ];
    }
    return $items;
  }

  /**
   * The values a page is created with.
   *
   * A page whose definition names no layout states that it has none. The
   * pages production has were created before a Canvas page had one, and the
   * frontend draws each as it always did. A site that creates them now gets
   * the same pages: left out, the field's default would make each a landing
   * page.
   *
   * @param array{title: string, description: string, layout?: string} $definition
   *   The page, as pages() returns it.
   * @param array<int, array<string, string>> $items
   *   The page's component items, as items() built them.
   * @param int $owner
   *   The ID of the account the page is created as.
   *
   * @return array<string, mixed>
   *   The values for the page's storage to create it from.
   */
  public static function values(array $definition, array $items, int $owner): array {
    return [
      'title' => $definition['title'],
      'description' => $definition['description'],
      'components' => $items,
      'owner' => $owner,
      'status' => 1,
      'layout' => $definition['layout'] ?? NULL,
    ];
  }

  /**
   * A formatted text input's value.
   *
   * @return array{value: string, format: string}
   *   The markup and Canvas's own text format.
   */
  private static function html(string ...$markup): array {
    return ['value' => implode('', $markup), 'format' => self::FORMAT];
  }

}
