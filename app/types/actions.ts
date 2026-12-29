export type ActionType = 'file' | 'shell' | 'delete' | 'read' | 'search';

export interface BaseAction {
  content: string;
}

export interface FileAction extends BaseAction {
  type: 'file';
  filePath: string;
}

export interface DeleteAction extends BaseAction {
  type: 'delete';
  filePath: string;
}

export interface ReadAction extends BaseAction {
  type: 'read';
  filePath: string;
}

export interface SearchAction extends BaseAction {
  type: 'search';
  query: string;
}

export interface ShellAction extends BaseAction {
  type: 'shell';
}

export type HeraAction = FileAction | DeleteAction | ReadAction | SearchAction | ShellAction;

/** Backwards-compatible alias kept for existing imports. */
export type BoltAction = HeraAction;
export type BoltActionData = HeraAction | BaseAction;
export type HeraActionData = BoltActionData;
