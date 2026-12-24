<?php

/**
 * @file
 * Deploy hooks: content changes a release makes once, after its config.
 */

declare(strict_types=1);

use Drupal\Core\Cache\Cache;
use Drupal\Core\Utility\UpdateException;
use Drupal\druxtjsorg\CalloutText;
use Drupal\druxtjsorg\HomeDemo;
use Drupal\druxtjsorg\NextSteps;
use Drupal\druxtjsorg\SiteComponents;
use Drupal\druxtjsorg\SitePages;
use Drupal\druxtjsorg\TopicUuid;
use Drupal\node\Entity\Node;
use Drupal\node\NodeInterface;
use Drupal\paragraphs\Entity\Paragraph;
use Drupal\taxonomy\Entity\Term;

/**
 * Takes the blockquote marker out of every callout.
 *
 * The callouts came from markdown pages, where a callout was a blockquote.
 * The paragraph is the callout now, so the marker drew a quote inside the
 * callout's box. Each page whose callouts change gets a new revision, with
 * each changed paragraph at a new revision. Runs again without effect: a
 * callout that is not a blockquote throughout is left alone.
 */
function druxtjsorg_deploy_callout_quotes(array &$sandbox): string {
  $storage = \Drupal::entityTypeManager()->getStorage('node');
  $nids = $storage->getQuery()->accessCheck(FALSE)->condition('type', 'doc_page')->execute();
  $callouts = 0;
  $pages = 0;
  foreach ($storage->loadMultiple($nids) as $node) {
    assert($node instanceof NodeInterface);
    $changed = FALSE;
    // Each paragraph is changed on the item that holds it, so the node's new
    // revision references the paragraph's new revision when it is saved.
    foreach ($node->get('field_content') as $item) {
      $paragraph = $item->entity;
      if (!$paragraph || $paragraph->bundle() !== 'docs_callout' || $paragraph->get('field_callout')->isEmpty()) {
        continue;
      }
      $value = $paragraph->get('field_callout')->value;
      $text = CalloutText::unquote($value);
      if ($text === $value) {
        continue;
      }
      $paragraph->set('field_callout', ['value' => $text, 'format' => $paragraph->get('field_callout')->format]);
      $paragraph->setNewRevision(TRUE);
      $paragraph->save();
      // The item keeps naming the revision it loaded; point it at the new one.
      $item->target_revision_id = $paragraph->getRevisionId();
      $changed = TRUE;
      $callouts++;
    }
    if ($changed) {
      $node->setNewRevision(TRUE);
      $node->setRevisionLogMessage('The callouts lost the blockquote marker their markdown kept.');
      $node->setRevisionCreationTime(\Drupal::time()->getRequestTime());
      $node->save();
      $pages++;
    }
  }
  return "Took the blockquote marker out of $callouts callouts on $pages pages.";
}

/**
 * Moves the hand-written "Where to go next" lists into the field, and drops the landings' lists.
 *
 * Each page's section becomes its `field_next` links: a path that is a page
 * on this site becomes a link to that node, so it follows a rename or a move,
 * and any other path, a generated API page say, stays a path with its text.
 * A landing's list goes, since the docs_section view renders it now. Runs
 * again without effect: a page without the section is left alone.
 */
function druxtjsorg_deploy_next_steps(array &$sandbox): string {
  $storage = \Drupal::entityTypeManager()->getStorage('node');
  $alias = \Drupal::service('path_alias.manager');
  $nids = $storage->getQuery()->accessCheck(FALSE)->condition('type', 'doc_page')->execute();
  $pages = 0;
  $landings = 0;
  foreach ($storage->loadMultiple($nids) as $node) {
    assert($node instanceof NodeInterface);
    $landing = (bool) $node->get('field_is_landing')->value;
    $changed = FALSE;
    // Each paragraph is changed on the item that holds it, so the node's new
    // revision references the paragraph's new revision when it is saved.
    foreach ($node->get('field_content') as $delta => $item) {
      $paragraph = $item->entity;
      if (!$paragraph || $paragraph->bundle() !== 'docs_text' || $paragraph->get('field_text')->isEmpty()) {
        continue;
      }
      $value = $paragraph->get('field_text')->value;
      $result = $landing ? NextSteps::extractLanding($value) : NextSteps::extract($value);
      if (!$result['links']) {
        continue;
      }
      if (!$landing) {
        $links = [];
        foreach ($result['links'] as $link) {
          $system = $alias->getPathByAlias($link['path']);
          $nid = preg_match('#^/node/(\d+)$#', $system, $m) ? (int) $m[1] : NULL;
          $links[] = ['uri' => NextSteps::uri($link['path'], $nid), 'title' => $link['title']];
        }
        $node->set('field_next', $links);
      }
      $format = $paragraph->get('field_text')->format;
      $paragraph->set('field_text', ['value' => $landing ? $result['before'] : $result['text'], 'format' => $format]);
      $paragraph->setNewRevision(TRUE);
      $paragraph->save();
      // The item keeps naming the revision it loaded; point it at the new one.
      $item->target_revision_id = $paragraph->getRevisionId();
      $changed = TRUE;
      if ($landing) {
        // The list's block takes the list's place, and the prose that followed
        // the list follows the block, each inside the layout section the text
        // sits in. The tutorials read in order; the other sections group.
        $section = $node->get('field_section')->entity;
        $sequence = $section && $section->label() === 'Tutorials';
        $added = [NextSteps::sectionList($section ? (int) $section->id() : NULL, $sequence ? 'sequence' : 'default')];
        if ($result['after'] !== '') {
          $added[] = ['type' => 'docs_text', 'field_text' => ['value' => $result['after'], 'format' => $format]];
        }
        $insert = [];
        foreach ($added as $values) {
          $new = Paragraph::create($values);
          $new->setAllBehaviorSettings($paragraph->getAllBehaviorSettings());
          $new->save();
          $insert[] = ['target_id' => $new->id(), 'target_revision_id' => $new->getRevisionId()];
        }
        $items = $node->get('field_content')->getValue();
        array_splice($items, $delta + 1, 0, $insert);
        $node->set('field_content', $items);
        break;
      }
    }
    if ($changed) {
      $node->setNewRevision(TRUE);
      $node->setRevisionLogMessage($landing ? 'The list of this section\'s pages comes from the docs_section view now, where the list was.' : 'The "Where to go next" list moved to the field.');
      $node->setRevisionCreationTime(\Drupal::time()->getRequestTime());
      $node->save();
      $landing ? $landings++ : $pages++;
    }
  }
  return "Moved the next-step lists of $pages pages into the field, and dropped the lists of $landings landings.";
}

/**
 * Groups the how-to guides and the concepts under topic headings.
 *
 * The documentation_topic terms are created in their order, and each page
 * named here takes its topic. A page not named keeps none and lists first,
 * under no heading. Runs again without change.
 */
function druxtjsorg_deploy_topics(array &$sandbox): string {
  $terms = \Drupal::entityTypeManager()->getStorage('taxonomy_term');
  $alias = \Drupal::service('path_alias.manager');
  $created = 0;
  $assigned = 0;
  foreach (NextSteps::TOPICS as $weight => [$name, $paths]) {
    $existing = $terms->loadByProperties(['vid' => 'documentation_topic', 'name' => $name]);
    $term = $existing ? reset($existing) : NULL;
    if (!$term) {
      $term = Term::create([
        'vid' => 'documentation_topic',
        'name' => $name,
        'weight' => $weight,
        'uuid' => TopicUuid::for($name),
      ]);
      $term->save();
      $created++;
    }
    foreach ($paths as $path) {
      $system = $alias->getPathByAlias($path);
      $node = preg_match('#^/node/(\d+)$#', $system, $m) ? Node::load($m[1]) : NULL;
      if (!$node || (int) $node->get('field_topic')->target_id === (int) $term->id()) {
        continue;
      }
      $node->set('field_topic', $term->id());
      $node->setNewRevision(TRUE);
      $node->setRevisionLogMessage('The page took its topic for the section landing.');
      $node->setRevisionCreationTime(\Drupal::time()->getRequestTime());
      $node->save();
      $assigned++;
    }
  }
  return "Created $created topics and gave $assigned pages theirs.";
}

/**
 * Gives every documentation topic its UUID, the same on every site.
 *
 * The topics were created by name, so each environment had its own random
 * UUIDs and a page deployed between sites named a topic the target lacked.
 * The UUID field is read-only on the entity, so the row is updated directly
 * and the term's caches cleared. Runs again without change, and stops
 * before any change when two topics share a name.
 */
function druxtjsorg_deploy_topic_uuids(): string {
  $storage = \Drupal::entityTypeManager()->getStorage('taxonomy_term');
  $terms = $storage->loadByProperties(['vid' => 'documentation_topic']);
  // Two topics with one name would take one UUID, and the second update
  // would fail on the unique key after the first had already changed.
  $names = [];
  foreach ($terms as $term) {
    $names[$term->label()][] = $term->id();
  }
  $duplicates = array_filter($names, fn(array $ids) => count($ids) > 1);
  if ($duplicates) {
    $list = implode('; ', array_map(fn(string $name, array $ids) => "$name (" . implode(', ', $ids) . ')', array_keys($duplicates), $duplicates));
    throw new UpdateException("Topics share a name and cannot be re-keyed: $list. Merge or rename them first.");
  }
  $changed = 0;
  foreach ($terms as $term) {
    $uuid = TopicUuid::for($term->label());
    if ($term->uuid() === $uuid) {
      continue;
    }
    \Drupal::database()->update('taxonomy_term_data')
      ->fields(['uuid' => $uuid])
      ->condition('tid', $term->id())
      ->execute();
    $changed++;
  }
  if ($changed) {
    $storage->resetCache();
    Cache::invalidateTags(['taxonomy_term_list', 'taxonomy_term_values']);
  }
  return "Re-keyed $changed topics.";
}

/**
 * Installs the Workspace field on paragraphs, which Workspaces now tracks.
 *
 * The site keeps paragraphs tracked by Workspaces (WorkspaceEntityTypeHooks),
 * so core declares its Workspace revision field on them. A database copied
 * from before that has no column for it, and every revision query on a
 * paragraph, the live working copy's included, failed with "'workspace' not
 * found". A deploy hook rather than a post update: on a copy of production
 * the site module is installed by the configuration import, after the
 * updates have run, so a post update of its own is never pending there.
 */
function druxtjsorg_deploy_paragraph_workspace_field(): string {
  $manager = \Drupal::entityDefinitionUpdateManager();
  if ($manager->getFieldStorageDefinition('workspace', 'paragraph')) {
    return 'The paragraph Workspace field was already installed.';
  }
  $definitions = \Drupal::service('entity_field.manager')->getFieldStorageDefinitions('paragraph');
  if (!isset($definitions['workspace'])) {
    return 'Paragraphs are not tracked by Workspaces; nothing to install.';
  }
  $manager->installFieldStorageDefinition('workspace', 'paragraph', 'workspaces',
    $definitions['workspace']);
  return 'Installed the Workspace field on paragraphs.';
}

/**
 * Installs the preview layouts field on consumers.
 *
 * consumer_node_preview declares the field in hook_entity_base_field_info().
 * The copy the site carried before its release installed the storage with
 * an update hook, which the release does not ship, so a database that ran
 * the earlier copy without that update has the field declared and no table
 * for it. A deploy hook for the same reason as the paragraph field above.
 */
function druxtjsorg_deploy_consumer_preview_layouts(): string {
  $manager = \Drupal::entityDefinitionUpdateManager();
  if ($manager->getFieldStorageDefinition('preview_layouts', 'consumer')) {
    return 'The consumer preview layouts field was already installed.';
  }
  $definitions = \Drupal::service('entity_field.manager')->getFieldStorageDefinitions('consumer');
  if (!isset($definitions['preview_layouts'])) {
    return 'consumer_node_preview declares no preview layouts field; nothing to install.';
  }
  $manager->installFieldStorageDefinition('preview_layouts', 'consumer', 'consumer_node_preview',
    $definitions['preview_layouts']);
  return 'Installed the preview layouts field on consumers.';
}

/**
 * Installs the Layout field on Canvas pages.
 *
 * CanvasPageLayoutHooks declares the field, and a site installed from then
 * on gets its columns with the entity. A database with Canvas pages from
 * before has none. The columns are added empty, so a page that exists keeps
 * no layout, which the frontend draws as it drew the page before, until an
 * editor chooses one. A deploy hook for the same reason as the paragraph
 * field above.
 */
function druxtjsorg_deploy_canvas_page_layout(): string {
  if (!\Drupal::entityTypeManager()->hasDefinition('canvas_page')) {
    return 'Canvas is not installed; nothing to install.';
  }
  $manager = \Drupal::entityDefinitionUpdateManager();
  if ($manager->getFieldStorageDefinition('layout', 'canvas_page')) {
    return 'The Canvas page layout field was already installed.';
  }
  $definitions = \Drupal::service('entity_field.manager')->getFieldStorageDefinitions('canvas_page');
  if (!isset($definitions['layout'])) {
    return 'Canvas pages declare no layout field; nothing to install.';
  }
  $manager->installFieldStorageDefinition('layout', 'canvas_page', 'druxtjsorg', $definitions['layout']);
  return 'Installed the layout field on Canvas pages.';
}

/**
 * Adds the columns consumer_node_preview 1.0.0-rc1 gives preview targets.
 *
 * The release adds a last seen time to each preview target, and its update
 * for a site that ran an earlier copy adds only the expiry column. Drupal
 * changes a field's columns only while it holds no data, and a site that
 * registers its frontend has targets stored, so the missing columns are added
 * here, with the rows left as they are. Their last seen time stays empty, as
 * for a target added by hand. A deploy hook for the same reason as the
 * paragraph field above.
 */
function druxtjsorg_deploy_preview_targets_last_seen(): string {
  $manager = \Drupal::entityDefinitionUpdateManager();
  $definition = \Drupal::service('entity_field.manager')->getFieldStorageDefinitions('consumer')['preview_targets'] ?? NULL;
  if (!$definition || !$manager->getFieldStorageDefinition('preview_targets', 'consumer')) {
    return 'Consumers have no installed preview targets field; nothing to update.';
  }
  // The storage and its schema handler keep both methods protected.
  $storage = \Drupal::entityTypeManager()->getStorage('consumer');
  $handler = (new \ReflectionMethod($storage, 'getStorageSchema'))->invoke($storage);
  // What the field's tables should hold, as Drupal would create them now.
  $expected = (new \ReflectionMethod($handler, 'getSchemaFromStorageDefinition'))->invoke($handler, $definition);
  $schema = \Drupal::database()->schema();
  $added = [];
  foreach ($expected as $table => $table_schema) {
    foreach ($table_schema['fields'] as $column => $spec) {
      if ($schema->tableExists($table) && !$schema->fieldExists($table, $column)) {
        $schema->addField($table, $column, $spec);
        $added[] = "$table.$column";
      }
    }
  }
  // Record the schema and definition as installed, so Drupal reports no
  // pending change for the field.
  \Drupal::keyValue('entity.storage_schema.sql')->set('consumer.field_schema_data.preview_targets', $expected);
  \Drupal::service('entity.last_installed_schema.repository')->setLastInstalledFieldStorageDefinition($definition);
  return $added ? 'Added ' . implode(', ', $added) . '.' : 'The preview targets columns were already in place.';
}

/**
 * Drops workspace tracking rows whose revision is already the live one.
 *
 * A publish makes a workspace's revisions the default ones and then clears
 * its tracking rows from a listener on the post-publish event. A listener
 * that runs before it and throws leaves the rows behind, and the workspace
 * can then neither be deleted (the purge refuses a default revision) nor
 * reused. Such a row tracks a revision that is already live, so it goes.
 */
function druxtjsorg_deploy_prune_published_associations(): string {
  $database = \Drupal::database();
  $entity_type_manager = \Drupal::entityTypeManager();
  $rows = $database->select('workspace_association', 'wa')
    ->fields('wa', ['workspace', 'target_entity_type_id', 'target_entity_id', 'target_entity_revision_id'])
    ->execute()
    ->fetchAll();
  $pruned = 0;
  foreach ($rows as $row) {
    $storage = $entity_type_manager->getStorage($row->target_entity_type_id);
    $entity = $storage->load($row->target_entity_id);
    if ($entity && (int) $entity->getRevisionId() === (int) $row->target_entity_revision_id) {
      $database->delete('workspace_association')
        ->condition('workspace', $row->workspace)
        ->condition('target_entity_type_id', $row->target_entity_type_id)
        ->condition('target_entity_id', $row->target_entity_id)
        ->condition('target_entity_revision_id', $row->target_entity_revision_id)
        ->execute();
      $pruned++;
    }
  }
  if ($pruned) {
    Cache::invalidateTags(['workspace_list']);
  }
  return $pruned ? "Dropped $pruned workspace tracking row(s) whose revision is already live." : 'No workspace tracking row points at a live revision.';
}

/**
 * Moves every Canvas page to the site's own components.
 *
 * Canvas's editor previews through the site where CANVAS_SITE_URL is set,
 * and draws only the site's components as the site does: a page built from
 * this module's shows there as bare markup. Each such page gets a new
 * revision with its components moved to their twins, and its unsaved draft
 * is dropped, since that draft still holds the old ones. A page a workspace
 * is editing can only be saved in that workspace, so it is moved there,
 * and the live page follows when the workspace publishes. A page that does
 * not validate is left as it is and logged, so a rollout is never stopped by
 * one page. Runs again without effect. An environment without the variable
 * is left alone, because only the preview can draw the site's components.
 */
function druxtjsorg_deploy_canvas_site_components(): string {
  if (!getenv('CANVAS_SITE_URL')) {
    return 'Canvas does not preview through the site here; no page was moved.';
  }
  $entity_type_manager = \Drupal::entityTypeManager();
  if (!$entity_type_manager->hasDefinition('canvas_page') || !$entity_type_manager->hasDefinition('component')) {
    return 'Canvas is not installed; nothing to move.';
  }
  $versions = [];
  foreach ($entity_type_manager->getStorage('component')->loadMultiple() as $id => $component) {
    if (str_starts_with((string) $id, 'js.') && $component->status()) {
      $versions[$id] = $component->getActiveVersion();
    }
  }
  $storage = $entity_type_manager->getStorage('canvas_page');
  $tracker = \Drupal::hasService('workspaces.tracker') ? \Drupal::service('workspaces.tracker')
    : (\Drupal::hasService('workspaces.association') ? \Drupal::service('workspaces.association') : NULL);
  $workspace_manager = \Drupal::hasService('workspaces.manager') ? \Drupal::service('workspaces.manager') : NULL;
  $pages = 0;
  $components = 0;
  $left = [];
  $in_workspaces = [];
  $skipped = [];
  $move = function ($page) use ($versions, &$pages, &$components, &$left, &$skipped): void {
    [$items, $moved, $unmoved] = SiteComponents::move($page->get('components')->getValue(), $versions);
    $left = array_merge($left, $unmoved);
    if (!$moved) {
      return;
    }
    $page->set('components', $items);
    $violations = $page->validate();
    if (count($violations)) {
      $message = sprintf('Canvas page %s was left on its components, it does not validate on the site\'s: %s', $page->id(), strip_tags((string) $violations->get(0)->getMessage()));
      \Drupal::logger('druxtjsorg')->error($message);
      $skipped[] = $message;
      return;
    }
    $page->setNewRevision(TRUE);
    $page->setRevisionLogMessage("Moved to the site's own components.");
    $page->save();
    if (\Drupal::hasService('Drupal\\canvas\\AutoSave\\AutoSaveManager')) {
      \Drupal::service('Drupal\\canvas\\AutoSave\\AutoSaveManager')->delete($page);
    }
    $pages++;
    $components += $moved;
  };
  foreach ($storage->loadMultiple() as $id => $page) {
    $tracking = $tracker && $workspace_manager ? $tracker->getEntityTrackingWorkspaceIds($page) : [];
    if ($tracking) {
      // The workspace's own revision of the page, saved in that workspace.
      $workspace_id = reset($tracking);
      $before = $pages;
      $workspace_manager->executeInWorkspace($workspace_id, function () use ($storage, $id, $move): void {
        $move($storage->load($id));
      });
      if ($pages > $before) {
        $workspace = $entity_type_manager->getStorage('workspace')->load($workspace_id);
        $in_workspaces[] = $workspace ? $workspace->label() : $workspace_id;
      }
      continue;
    }
    $move($page);
  }
  $left = array_values(array_unique($left));
  $in_workspaces = array_values(array_unique($in_workspaces));
  return sprintf('Moved %d components on %d Canvas pages.', $components, $pages)
    . ($in_workspaces ? sprintf(' Moved inside the workspaces editing them, where the live page follows their publish: %s.', implode(', ', $in_workspaces)) : '')
    . ($left ? ' Left, for want of a twin at their version: ' . implode(', ', $left) . '.' : '')
    . ($skipped ? ' ' . implode(' ', $skipped) : '');
}

/**
 * Creates the Canvas pages the frontend serves from Drupal alone.
 *
 * The playground and the MCP server's page are Canvas pages, which the
 * frontend reads at their paths and has no copy of. Each is created here
 * once, from the site's own components, as Stuart's. A page that exists is
 * an editor's and is left as it is, so this runs again without effect.
 *
 * A documentation page that holds a path gives it up: its alias is deleted
 * and the page unpublished, since two pages cannot hold one path. A menu
 * link to that page becomes a link to the Canvas page. Anything
 * else at the path keeps it. A page a workspace is editing can only be saved
 * in that workspace, so its path is left alone and the Canvas page is not
 * created, which is logged. So is a page that needs a component not yet
 * installed, does not validate, or fails to save, which undoes what its path
 * had changed: a rollout is never stopped by one page.
 */
function druxtjsorg_deploy_canvas_site_pages(): string {
  $entity_type_manager = \Drupal::entityTypeManager();
  if (!$entity_type_manager->hasDefinition('canvas_page') || !$entity_type_manager->hasDefinition('component')) {
    return 'Canvas is not installed; no page was created.';
  }
  $versions = [];
  foreach ($entity_type_manager->getStorage('component')->loadMultiple() as $id => $component) {
    if (str_starts_with((string) $id, 'js.') && $component->status()) {
      $versions[$id] = $component->getActiveVersion();
    }
  }
  $storage = $entity_type_manager->getStorage('canvas_page');
  $aliases = $entity_type_manager->getStorage('path_alias');
  $tracker = \Drupal::hasService('workspaces.tracker') ? \Drupal::service('workspaces.tracker')
    : (\Drupal::hasService('workspaces.association') ? \Drupal::service('workspaces.association') : NULL);
  // Stuart's account on this site, and the first account anywhere else.
  $users = $entity_type_manager->getStorage('user');
  $owner = $users->load(2) ?? $users->load(1);
  $uuid = \Drupal::service('uuid');
  $switcher = \Drupal::service('account_switcher');
  $created = [];
  $kept = [];
  $skipped = [];
  $skip = function (string $message) use (&$skipped): void {
    \Drupal::logger('druxtjsorg')->error($message);
    $skipped[] = $message;
  };
  if ($owner) {
    $switcher->switchTo($owner);
  }
  try {
    foreach (SitePages::pages() as $alias => $definition) {
      $held = $aliases->loadByProperties(['alias' => $alias]);
      $nodes = [];
      $taken = FALSE;
      foreach ($held as $path_alias) {
        $path = $path_alias->getPath();
        $node = preg_match('#^/node/(\d+)$#', $path, $match) ? Node::load((int) $match[1]) : NULL;
        if ($match && (!$node || $node->bundle() === 'doc_page')) {
          // A documentation page, or the alias a deleted one left behind.
          $nodes[$path_alias->id()] = $node;
        }
        else {
          // A Canvas page, or anything else that is not a documentation page.
          $taken = TRUE;
        }
      }
      if ($taken) {
        $kept[] = $alias;
        continue;
      }
      $items = SitePages::items($definition['components'], $versions, fn (): string => $uuid->generate());
      if ($items === NULL) {
        $skip(sprintf('The Canvas page at %s was not created: a component it needs is not installed.', $alias));
        continue;
      }
      foreach ($nodes as $node) {
        if ($node && $tracker && $tracker->getEntityTrackingWorkspaceIds($node)) {
          $skip(sprintf('The Canvas page at %s was not created: a workspace is editing the page that holds the path.', $alias));
          continue 2;
        }
      }
      $page = $storage->create(SitePages::values($definition, $items, $owner ? (int) $owner->id() : 0));
      $violations = $page->validate();
      if (count($violations)) {
        $skip(sprintf('The Canvas page at %s was not created, it does not validate: %s', $alias, strip_tags((string) $violations->get(0)->getMessage())));
        continue;
      }
      // The path changes hands whole: a save that fails leaves the
      // documentation page published at its alias.
      $transaction = \Drupal::database()->startTransaction();
      try {
        foreach ($nodes as $alias_id => $node) {
          $aliases->load($alias_id)?->delete();
          if ($node instanceof NodeInterface && $node->isPublished()) {
            $node->setUnpublished();
            // Moderation decides whether a moderated page is published.
            if ($node->hasField('moderation_state')) {
              $node->set('moderation_state', 'archived');
            }
            $node->setNewRevision(TRUE);
            $node->setRevisionLogMessage('Replaced by a Canvas page at the same path.');
            $node->setRevisionCreationTime(\Drupal::time()->getRequestTime());
            if ($owner) {
              $node->setRevisionUserId($owner->id());
            }
            $node->save();
          }
        }
        $page->set('path', ['alias' => $alias]);
        $page->save();
        // A menu link to the documentation page is a link to the Canvas
        // page now. Left on the archived page it would leave the menu.
        _druxtjsorg_canvas_page_menu_links(array_map(fn ($node) => (int) $node->id(), array_filter($nodes)), (int) $page->id());
      }
      catch (\Throwable $error) {
        $transaction->rollBack();
        // What the failed saves cached is no longer what the database holds.
        $aliases->resetCache();
        $entity_type_manager->getStorage('node')->resetCache();
        if ($entity_type_manager->hasDefinition('menu_link_content')) {
          $entity_type_manager->getStorage('menu_link_content')->resetCache();
        }
        $skip(sprintf('The Canvas page at %s was not created, its save failed: %s', $alias, $error->getMessage()));
        continue;
      }
      unset($transaction);
      $created[] = $alias;
    }
  }
  finally {
    if ($owner) {
      $switcher->switchBack();
    }
  }
  return sprintf('Created %d Canvas pages%s.', count($created), $created ? ': ' . implode(', ', $created) : '')
    . ($kept ? ' Already there: ' . implode(', ', $kept) . '.' : '')
    . ($skipped ? ' ' . implode(' ', $skipped) : '');
}

/**
 * Points the menu links of replaced documentation pages at their Canvas pages.
 *
 * The site pages hook does this as it creates a page. An environment that
 * created its pages before that hook repaired menu links has them already,
 * and a hook that has run does not run again, so its links are repaired here.
 * The alias that tied the two pages together is gone by then, so the
 * documentation page a Canvas page replaced is the one SitePages names.
 */
function druxtjsorg_deploy_canvas_site_page_menu_links(): string {
  $entity_type_manager = \Drupal::entityTypeManager();
  if (!$entity_type_manager->hasDefinition('canvas_page') || !$entity_type_manager->hasDefinition('menu_link_content')) {
    return 'Canvas or menu links are not installed; no menu link was changed.';
  }
  $aliases = $entity_type_manager->getStorage('path_alias');
  $nodes = $entity_type_manager->getStorage('node');
  $changed = 0;
  foreach (SitePages::REPLACES as $alias => $node_uuid) {
    foreach ($aliases->loadByProperties(['alias' => $alias]) as $path_alias) {
      if (!preg_match('#^/page/(\d+)$#', $path_alias->getPath(), $match)) {
        continue;
      }
      $replaced = [];
      foreach ($nodes->loadByProperties(['uuid' => $node_uuid]) as $node) {
        // Still published, it was not replaced: something else was.
        if (!$node->isPublished()) {
          $replaced[] = (int) $node->id();
        }
      }
      $changed += _druxtjsorg_canvas_page_menu_links($replaced, (int) $match[1]);
    }
  }
  return sprintf('Pointed %d menu links at Canvas pages.', $changed);
}

/**
 * Points the menu links to the given nodes at a Canvas page.
 *
 * A link's query and fragment are kept, and a link to any other node is left
 * as it is.
 *
 * @param int[] $node_ids
 *   The nodes the Canvas page replaced.
 * @param int $page_id
 *   The Canvas page.
 *
 * @return int
 *   How many menu links changed.
 */
function _druxtjsorg_canvas_page_menu_links(array $node_ids, int $page_id): int {
  $entity_type_manager = \Drupal::entityTypeManager();
  if (!$node_ids || !$entity_type_manager->hasDefinition('menu_link_content')) {
    return 0;
  }
  $storage = $entity_type_manager->getStorage('menu_link_content');
  $query = $storage->getQuery()->accessCheck(FALSE);
  $targets = $query->orConditionGroup();
  foreach ($node_ids as $node_id) {
    foreach (['entity:node/' . $node_id, 'internal:/node/' . $node_id] as $uri) {
      $targets->condition('link.uri', $uri);
      $targets->condition('link.uri', $uri . '?', 'STARTS_WITH');
      $targets->condition('link.uri', $uri . '#', 'STARTS_WITH');
    }
  }
  $ids = $query->condition($targets)->execute();
  $pattern = '#^(?:entity:|internal:/)node/(?:' . implode('|', $node_ids) . ')(?=[?\#]|$)#';
  foreach ($storage->loadMultiple($ids) as $menu_link) {
    $link = $menu_link->get('link')->first()->getValue();
    $link['uri'] = preg_replace($pattern, 'entity:canvas_page/' . $page_id, $link['uri']);
    $menu_link->set('link', $link);
    $menu_link->save();
  }
  return count($ids);
}

/**
 * Puts the browser demo on the front page, in the showcase's place.
 *
 * The front page is a Canvas page, and its sections are content, so a
 * release that adds the demo's component leaves the page as it was. The
 * showcase there gives way to the demo, which keeps its heading and its
 * button. The page gets a new revision as Stuart's. A page with a draft
 * in Canvas that is not published is left as it is and logged: the draft
 * still holds the showcase, and dropping it would lose an editor's other
 * changes. A page a workspace
 * is editing can only be saved in that workspace, so it is changed there,
 * and the live page follows when the workspace publishes. A page that does
 * not validate is left as it is and logged. Runs again without effect: a
 * page with the demo, or without a showcase, is an editor's own.
 */
function druxtjsorg_deploy_home_browser_demo(): string {
  $entity_type_manager = \Drupal::entityTypeManager();
  if (!$entity_type_manager->hasDefinition('canvas_page') || !$entity_type_manager->hasDefinition('component')) {
    return 'Canvas is not installed; the front page was left as it is.';
  }
  $component = $entity_type_manager->getStorage('component')->load(HomeDemo::DEMO);
  if (!$component || !$component->status()) {
    return 'The browser demo component is not installed; the front page was left as it is.';
  }
  $versions = [HomeDemo::DEMO => $component->getActiveVersion()];
  $aliases = $entity_type_manager->getStorage('path_alias')->loadByProperties(['alias' => HomeDemo::ALIAS]);
  $id = NULL;
  foreach ($aliases as $alias) {
    if (preg_match('#^/page/(\d+)$#', $alias->getPath(), $match)) {
      $id = (int) $match[1];
    }
  }
  $storage = $entity_type_manager->getStorage('canvas_page');
  if ($id === NULL || !$storage->load($id)) {
    return sprintf('No Canvas page is at %s; nothing was changed.', HomeDemo::ALIAS);
  }
  $uuid = \Drupal::service('uuid');
  $users = $entity_type_manager->getStorage('user');
  // Stuart's account on this site, and the first account anywhere else.
  $owner = $users->load(2) ?? $users->load(1);
  $result = 'The front page has the browser demo already, or has no showcase to replace.';
  $saved = FALSE;
  $place = function ($page) use ($versions, $uuid, $owner, &$result, &$saved): void {
    $items = HomeDemo::place($page->get('components')->getValue(), $versions, fn (): string => $uuid->generate());
    if ($items === NULL) {
      return;
    }
    // Canvas keeps one draft for the whole page, and it would put the
    // showcase back on its next publish. Dropping it would lose whatever
    // else the editor changed, so the page waits for the editor.
    $drafts = \Drupal::hasService('Drupal\\canvas\\AutoSave\\AutoSaveManager') ? \Drupal::service('Drupal\\canvas\\AutoSave\\AutoSaveManager') : NULL;
    if ($drafts && !$drafts->getAutoSaveEntity($page)->isEmpty()) {
      $result = 'The front page has changes in Canvas that are not published, so it was left as it is. Publish or discard them, then swap the Showcase for the Browser demo in Canvas.';
      \Drupal::logger('druxtjsorg')->warning($result);
      return;
    }
    $page->set('components', $items);
    $violations = $page->validate();
    if (count($violations)) {
      $result = sprintf('The front page was left as it is, it does not validate with the browser demo: %s', strip_tags((string) $violations->get(0)->getMessage()));
      \Drupal::logger('druxtjsorg')->error($result);
      return;
    }
    $page->setNewRevision(TRUE);
    $page->setRevisionLogMessage('Replaced the showcase with the browser demo.');
    $page->setRevisionCreationTime(\Drupal::time()->getRequestTime());
    if ($owner) {
      $page->setRevisionUserId($owner->id());
    }
    $page->save();
    $saved = TRUE;
    $result = 'The browser demo replaced the showcase on the front page.';
  };
  $tracker = \Drupal::hasService('workspaces.tracker') ? \Drupal::service('workspaces.tracker')
    : (\Drupal::hasService('workspaces.association') ? \Drupal::service('workspaces.association') : NULL);
  $workspace_manager = \Drupal::hasService('workspaces.manager') ? \Drupal::service('workspaces.manager') : NULL;
  // The workspace that has the page's latest revision is the one that can
  // take another: a parent still on an older revision would refuse it.
  $tracking = [];
  if ($tracker && $workspace_manager) {
    $tracking = $tracker->getEntityTrackingWorkspaceIds($storage->load($id), TRUE)
      ?: $tracker->getEntityTrackingWorkspaceIds($storage->load($id));
  }
  if ($tracking) {
    $workspace_id = reset($tracking);
    $workspace_manager->executeInWorkspace($workspace_id, function () use ($storage, $id, $place): void {
      $place($storage->load($id));
    });
    $workspace = $entity_type_manager->getStorage('workspace')->load($workspace_id);
    $label = $workspace ? $workspace->label() : $workspace_id;
    return $result . ($saved
      ? sprintf(' Changed inside the workspace editing the page, where the live page follows its publish: %s.', $label)
      : sprintf(' The page is being edited in a workspace: %s.', $label));
  }
  $place($storage->load($id));
  return $result;
}

/**
 * Sends the front page's demo section to the examples.
 *
 * The section's text and button were about the example apps page, which the
 * examples took the place of. They are stored with the front page, so a
 * release that changes the component's defaults leaves them as they were.
 * Each input that is still what an earlier release gave it becomes this
 * release's, and one an editor changed stays. The page gets a new revision
 * as Stuart's. A page with a draft in Canvas that is not published is left
 * as it is and logged: the draft holds the earlier text, and dropping it
 * would lose an editor's other changes. A page a workspace is editing can
 * only be saved in that workspace, so it is changed there, and the live page
 * follows when the workspace publishes. A page that does not validate is
 * left as it is and logged. Runs again without effect: the inputs are no
 * longer an earlier release's.
 */
function druxtjsorg_deploy_home_examples_link(): string {
  $entity_type_manager = \Drupal::entityTypeManager();
  if (!$entity_type_manager->hasDefinition('canvas_page') || !$entity_type_manager->hasDefinition('component')) {
    return 'Canvas is not installed; the front page was left as it is.';
  }
  $component = $entity_type_manager->getStorage('component')->load(HomeDemo::DEMO);
  if (!$component || !$component->status()) {
    return 'The browser demo component is not installed; the front page was left as it is.';
  }
  $aliases = $entity_type_manager->getStorage('path_alias')->loadByProperties(['alias' => HomeDemo::ALIAS]);
  $id = NULL;
  foreach ($aliases as $alias) {
    if (preg_match('#^/page/(\d+)$#', $alias->getPath(), $match)) {
      $id = (int) $match[1];
    }
  }
  $storage = $entity_type_manager->getStorage('canvas_page');
  if ($id === NULL || !$storage->load($id)) {
    return sprintf('No Canvas page is at %s; nothing was changed.', HomeDemo::ALIAS);
  }
  $users = $entity_type_manager->getStorage('user');
  // Stuart's account on this site, and the first account anywhere else.
  $owner = $users->load(2) ?? $users->load(1);
  $result = 'The front page has no demo section with an earlier release\'s text or link; nothing was changed.';
  $saved = FALSE;
  $relink = function ($page) use ($owner, &$result, &$saved): void {
    $items = HomeDemo::relink($page->get('components')->getValue());
    if ($items === NULL) {
      return;
    }
    // Canvas keeps one draft for the whole page, and it would put the
    // earlier text back on its next publish. Dropping it would lose whatever
    // else the editor changed, so the page waits for the editor.
    $drafts = \Drupal::hasService('Drupal\\canvas\\AutoSave\\AutoSaveManager') ? \Drupal::service('Drupal\\canvas\\AutoSave\\AutoSaveManager') : NULL;
    if ($drafts && !$drafts->getAutoSaveEntity($page)->isEmpty()) {
      $result = 'The front page has changes in Canvas that are not published, so it was left as it is. Publish or discard them, then point the Browser demo\'s text and button at /examples in Canvas.';
      \Drupal::logger('druxtjsorg')->warning($result);
      return;
    }
    $page->set('components', $items);
    $violations = $page->validate();
    if (count($violations)) {
      $result = sprintf('The front page was left as it is, it does not validate with its demo section sent to the examples: %s', strip_tags((string) $violations->get(0)->getMessage()));
      \Drupal::logger('druxtjsorg')->error($result);
      return;
    }
    $page->setNewRevision(TRUE);
    $page->setRevisionLogMessage('Sent the demo section to the examples.');
    $page->setRevisionCreationTime(\Drupal::time()->getRequestTime());
    if ($owner) {
      $page->setRevisionUserId($owner->id());
    }
    $page->save();
    $saved = TRUE;
    $result = 'The front page\'s demo section goes to the examples.';
  };
  $tracker = \Drupal::hasService('workspaces.tracker') ? \Drupal::service('workspaces.tracker')
    : (\Drupal::hasService('workspaces.association') ? \Drupal::service('workspaces.association') : NULL);
  $workspace_manager = \Drupal::hasService('workspaces.manager') ? \Drupal::service('workspaces.manager') : NULL;
  // The workspace that has the page's latest revision is the one that can
  // take another: a parent still on an older revision would refuse it.
  $tracking = [];
  if ($tracker && $workspace_manager) {
    $tracking = $tracker->getEntityTrackingWorkspaceIds($storage->load($id), TRUE)
      ?: $tracker->getEntityTrackingWorkspaceIds($storage->load($id));
  }
  if ($tracking) {
    $workspace_id = reset($tracking);
    $workspace_manager->executeInWorkspace($workspace_id, function () use ($storage, $id, $relink): void {
      $relink($storage->load($id));
    });
    $workspace = $entity_type_manager->getStorage('workspace')->load($workspace_id);
    $label = $workspace ? $workspace->label() : $workspace_id;
    return $result . ($saved
      ? sprintf(' Changed inside the workspace editing the page, where the live page follows its publish: %s.', $label)
      : sprintf(' The page is being edited in a workspace: %s.', $label));
  }
  $relink($storage->load($id));
  return $result;
}

/**
 * Creates the examples page on a site whose other Canvas pages are there.
 *
 * Production ran the site pages hook before SitePages had this page, and a
 * hook that has run does not run again on a copy of its database. The name
 * sorts after the hook that installs the layout field, since the page has a
 * layout. Runs again without effect: a page that exists is left as it is.
 */
function druxtjsorg_deploy_examples_page(): string {
  return druxtjsorg_deploy_canvas_site_pages();
}
