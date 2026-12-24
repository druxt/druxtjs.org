<?php

declare(strict_types=1);

namespace Drupal\druxtjsorg\Hook;

use Drupal\Core\Entity\EntityTypeInterface;
use Drupal\Core\Field\BaseFieldDefinition;
use Drupal\Core\Hook\Attribute\Hook;
use Drupal\Core\StringTranslation\TranslatableMarkup;

/**
 * An editor chooses how the frontend lays a Canvas page out.
 *
 * A landing page takes the full width, with the sidebar collapsed to its
 * icons. A documentation page has the sidebar open, a column of text and a
 * table of contents. The frontend reads the choice from JSON:API with the
 * page. A page with none keeps the layout the frontend gave it before the
 * field existed.
 *
 * A base field, because Canvas builds its page settings from the entity's
 * form display and a Canvas page has no stored one: a base field's own
 * display options put it on the form.
 */
final class CanvasPageLayoutHooks {

  /**
   * The full width, with the sidebar collapsed to its icons.
   */
  public const LANDING = 'landing';

  /**
   * The sidebar, a column of text and a table of contents.
   */
  public const DOCUMENTATION = 'documentation';

  /**
   * Implements hook_entity_base_field_info().
   *
   * Revisionable, so a draft and a workspace each carry their own choice,
   * and not translatable: the layout is the page's, in every language. A new
   * page starts as a landing page. A page saved before the field has no
   * value, and the deploy hook that installs the storage gives it none.
   */
  #[Hook('entity_base_field_info')]
  public function entityBaseFieldInfo(EntityTypeInterface $entity_type): array {
    if ($entity_type->id() !== 'canvas_page') {
      return [];
    }
    return [
      'layout' => BaseFieldDefinition::create('list_string')
        ->setLabel(new TranslatableMarkup('Layout'))
        ->setDescription(new TranslatableMarkup('Landing gives the page the full width and collapses the sidebar to its icons. Documentation keeps the sidebar open, with a column of text and a table of contents.'))
        ->setRevisionable(TRUE)
        ->setTranslatable(FALSE)
        ->setSetting('allowed_values', [
          self::LANDING => 'Landing',
          self::DOCUMENTATION => 'Documentation',
        ])
        ->setDefaultValue(self::LANDING)
        // Above Canvas's page template section, which its form puts at 35.
        ->setDisplayOptions('form', [
          'type' => 'options_select',
          'weight' => 34,
        ]),
    ];
  }

}
