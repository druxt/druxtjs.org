<?php

declare(strict_types=1);

namespace Drupal\Tests\druxtjsorg\Kernel;

use Drupal\Core\File\FileExists;
use Drupal\field\Entity\FieldConfig;
use Drupal\field\Entity\FieldStorageConfig;
use Drupal\file\Entity\File;
use Drupal\file\FileInterface;
use Drupal\KernelTests\KernelTestBase;
use Drupal\node\Entity\Node;
use Drupal\node\Entity\NodeType;
use Drupal\node\NodeInterface;
use Drupal\Tests\user\Traits\UserCreationTrait;
use Drupal\workspaces\Entity\Workspace;
use Drupal\workspaces\WorkspaceInterface;
use PHPUnit\Framework\Attributes\CoversNothing;
use PHPUnit\Framework\Attributes\Group;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;

/**
 * The files of a workspace that is deployed again, and then reverted.
 *
 * Workspaces Deploy sends every file a workspace's content refers to, the ones
 * the target already has included. The site patches the module so a second
 * deploy goes through and a revert leaves a file that is in use.
 */
#[CoversNothing]
#[Group('druxtjsorg')]
#[RunTestsInSeparateProcesses]
final class WorkspaceDeployFilesTest extends KernelTestBase {

  use UserCreationTrait;

  private const IMPORT = 'private://workspaces/import';

  /**
   * {@inheritdoc}
   */
  protected static $modules = [
    'system',
    'user',
    'field',
    'file',
    'node',
    'options',
    'serialization',
    'jsonapi',
    'workspaces',
    'workspaces_ui',
    'wse',
    'wse_deploy',
  ];

  /**
   * The private files directory.
   */
  private string $private;

  /**
   * The deployed workspace.
   */
  private WorkspaceInterface $stage;

  /**
   * The page the workspace changes.
   */
  private NodeInterface $page;

  /**
   * The file the workspace adds to the page.
   */
  private FileInterface $file;

  /**
   * {@inheritdoc}
   */
  protected function setUp(): void {
    parent::setUp();
    $this->installEntitySchema('user');
    $this->installEntitySchema('file');
    $this->installEntitySchema('node');
    $this->installEntitySchema('workspace');
    $this->installSchema('file', ['file_usage']);
    $this->installSchema('node', ['node_access']);
    $this->installSchema('workspaces', ['workspace_association', 'workspace_association_revision']);
    $this->installSchema('wse', ['workspace_published_revisions']);
    $this->installConfig(['wse', 'wse_deploy']);
    $this->config('wse_deploy.settings')->set('export_plugin', 'dummy')->save();
    // A real directory: the archive reader can't open the test's virtual one.
    $this->private = sys_get_temp_dir() . '/' . uniqid('deploy-files-', TRUE);
    mkdir($this->private);
    $this->setSetting('file_private_path', $this->private);
    $this->setSetting('wse_deploy.hash.key', 'key');
    $this->container->get('kernel')->rebuildContainer();
    $this->container = $this->container->get('kernel')->getContainer();
    // The import runs as user 1.
    $this->setCurrentUser($this->createUser([], NULL, TRUE, ['uid' => 1]));

    NodeType::create(['type' => 'doc_page', 'name' => 'Documentation page'])->save();
    FieldStorageConfig::create(['field_name' => 'field_file', 'entity_type' => 'node', 'type' => 'file'])->save();
    FieldConfig::create(['field_name' => 'field_file', 'entity_type' => 'node', 'bundle' => 'doc_page'])->save();

    $this->page = Node::create(['type' => 'doc_page', 'title' => 'Page', 'status' => 1]);
    $this->page->save();
    $this->stage = Workspace::create(['label' => 'Stage']);
    $this->stage->save();

    // The target after a first deploy: the workspace is there, and so are its
    // page and its file.
    $this->file = $this->newFile('diagram.txt');
    $this->container->get('workspaces.manager')->executeInWorkspace($this->stage->id(), function (): void {
      $page = Node::load($this->page->id());
      $page->set('field_file', ['target_id' => $this->file->id(), 'display' => 1]);
      $page->save();
    });
  }

  /**
   * {@inheritdoc}
   */
  protected function tearDown(): void {
    $this->container->get('file_system')->deleteRecursive($this->private);
    parent::tearDown();
  }

  /**
   * A workspace deploys again, and publishing then reverting keeps its file.
   */
  public function testASecondDeployAndARevertKeepAFileInUse(): void {
    $live = Node::create(['type' => 'doc_page', 'title' => 'Live page', 'status' => 1]);
    $live->set('field_file', ['target_id' => $this->file->id(), 'display' => 1]);
    $live->save();
    $this->deployAgain();
    self::assertSame('diagram.txt', $this->contents());

    $this->container->get('entity_type.manager')->getStorage('workspace')->load($this->stage->id())->publish();
    $this->revert();

    self::assertInstanceOf(FileInterface::class, $this->storedFile($this->file));
    self::assertSame('diagram.txt', $this->contents());
  }

  /**
   * A file whose bytes are gone from the target is put back.
   */
  public function testASecondDeployRestoresAMissingFile(): void {
    $this->deployAgain(function (): void {
      unlink($this->file->getFileUri());
    });

    self::assertSame('diagram.txt', $this->contents());
    self::assertSame($this->file->id(), $this->storedFile($this->file)->id());
  }

  /**
   * A revert still deletes a deployed file that nothing uses.
   */
  public function testARevertDeletesAFileNothingUses(): void {
    $unused = $this->newFile('unused.txt');
    $this->deployAgain();
    $path = self::IMPORT . '/data/files.json';
    $files = json_decode(file_get_contents($path), TRUE);
    $files['data'][] = ['type' => 'file--file', 'id' => $unused->uuid()];
    $files['data'][] = ['type' => 'file--file', 'id' => '00000000-0000-4000-8000-000000000000'];
    file_put_contents($path, json_encode($files));

    $this->container->get('entity_type.manager')->getStorage('workspace')->load($this->stage->id())->publish();
    $this->revert();

    self::assertNull($this->storedFile($unused));
    self::assertFileDoesNotExist($unused->getFileUri());
  }

  /**
   * Exports the workspace, and imports the export as the target would.
   */
  private function deployAgain(?callable $between = NULL): void {
    $this->container->get('wse_deploy.workspace_exporter')->exportToJson($this->stage);
    $file_system = $this->container->get('file_system');
    foreach (['data', 'files'] as $directory) {
      $file_system->mkdir(self::IMPORT . '/' . $directory, NULL, TRUE);
    }
    $file_system->copy('private://workspaces/export/' . $this->stage->id() . '/export.tar.gz', self::IMPORT . '/data/export.tar.gz', FileExists::Replace);
    $file_system->copy($this->file->getFileUri(), self::IMPORT . '/files/' . $this->file->uuid() . '.txt', FileExists::Replace);
    if ($between) {
      $between();
    }
    // The module saves an existing entity with an empty revision id, which
    // PHP warns about and Drupal ignores.
    $previous = set_error_handler(static function (int $level, string $message, ...$rest) use (&$previous) {
      return str_starts_with($message, 'array_flip(): Can only flip') || ($previous && $previous($level, $message, ...$rest));
    });
    try {
      $this->container->get('wse_deploy.workspace_importer')->importWorkspace(self::IMPORT);
    }
    finally {
      restore_error_handler();
    }
  }

  /**
   * Reverts the published workspace, as the target's revert command does.
   */
  private function revert(): void {
    $workspace = $this->container->get('entity_type.manager')->getStorage('workspace')->loadUnchanged($this->stage->id());
    $this->container->get('wse_deploy.workspace_importer')->revertImportedWorkspace($workspace, self::IMPORT);
  }

  /**
   * A saved file whose contents are its name.
   */
  private function newFile(string $name): FileInterface {
    file_put_contents('public://' . $name, $name);
    $file = File::create(['uri' => 'public://' . $name, 'filename' => $name, 'status' => 1]);
    $file->save();
    return $file;
  }

  /**
   * The file as the database has it now.
   */
  private function storedFile(FileInterface $file): ?FileInterface {
    return $this->container->get('entity_type.manager')->getStorage('file')->loadUnchanged($file->id());
  }

  /**
   * The contents of the workspace's file.
   */
  private function contents(): string {
    self::assertFileExists($this->file->getFileUri());
    return file_get_contents($this->file->getFileUri());
  }

}
