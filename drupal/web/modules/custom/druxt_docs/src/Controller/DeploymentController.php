<?php

declare(strict_types=1);

namespace Drupal\druxt_docs\Controller;

use Drupal\Core\Controller\ControllerBase;
use Symfony\Component\HttpFoundation\JsonResponse;

/**
 * Reports the deployment this site has finished applying.
 *
 * The frontend builds against Drupal, reading display configuration as it
 * goes, so a build that starts before a rollout has run its database
 * updates and imported its configuration bakes in the previous release's
 * shape. Waiting for content to exist does not detect that: on an
 * established site the content is already there throughout.
 *
 * So the rollout records its own revision here once its updates have
 * succeeded, and the frontend waits until the revision it reads back is
 * the one it was itself built from.
 *
 * A rollout that fails records that instead, with the time it failed, so
 * the frontend can stop waiting for a revision that will never arrive.
 */
final class DeploymentController extends ControllerBase {

  /**
   * The state key the rollout writes once its updates have succeeded.
   */
  public const STATE_KEY = 'druxt_docs.deployed_revision';

  /**
   * The state key a failed rollout writes: its revision and a timestamp.
   */
  public const FAILED_KEY = 'druxt_docs.failed_revision';

  /**
   * The deployed revision, or null before a rollout has recorded one.
   *
   * Answers 200 either way. "No rollout has recorded a revision" is a
   * state the caller has to handle, not a failure of this endpoint, and a
   * non-200 would be indistinguishable from the endpoint being absent.
   *
   * @return \Symfony\Component\HttpFoundation\JsonResponse
   *   The deployed revision.
   */
  public function deployment(): JsonResponse {
    $revision = $this->state()->get(self::STATE_KEY);

    $response = new JsonResponse([
      'revision' => is_string($revision) && $revision !== '' ? $revision : NULL,
      'failed' => self::failure($this->state()->get(self::FAILED_KEY)),
    ]);

    // A cached answer here would report the previous rollout's revision for
    // the length of the cache, which is the failure this endpoint exists to
    // prevent.
    $response->setPrivate();
    $response->setMaxAge(0);
    $response->headers->addCacheControlDirective('no-store');

    return $response;
  }

  /**
   * The failed rollout as the frontend reads it, or null.
   *
   * The time lets the frontend tell a failure of its own rollout from one
   * an earlier attempt at the same revision left behind.
   *
   * @param mixed $failed
   *   The stored value.
   *
   * @return array{revision: string, at: int}|null
   *   The failed revision and when it failed, in seconds since the epoch.
   */
  private static function failure(mixed $failed): ?array {
    if (!is_array($failed)) {
      return NULL;
    }
    $revision = $failed['revision'] ?? NULL;
    $at = $failed['at'] ?? NULL;
    if (!is_string($revision) || $revision === '' || !is_int($at)) {
      return NULL;
    }
    return ['revision' => $revision, 'at' => $at];
  }

}
