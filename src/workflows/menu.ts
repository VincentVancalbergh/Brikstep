/**
 * The Brikstep side bar: a plain menu of workflows (README, "User interface").
 *
 * It is a VS Code "tree view": the same kind of list as the file explorer. Each item runs the
 * brikstep.openWorkflow command when clicked, which opens that workflow as a tab in the center.
 * The side bar itself holds no other UI.
 */

import * as vscode from 'vscode';
import type { WorkflowId } from '../shared/messages';

/** A workflow in the menu. `built` is false for workflows that only open a "planned" page so far. */
export interface Workflow {
  id: WorkflowId;
  label: string;
  /** A codicon name; see https://microsoft.github.io/vscode-codicons/dist/codicon.html */
  icon: string;
  description: string;
  built: boolean;
}

/** The workflows in the order of the README, after the AI models tab. */
export const WORKFLOWS: Workflow[] = [
  // First, because the AI models are best set up before anything else.
  { id: 'aiModels', label: 'AI models', icon: 'hubot', built: true,
    description: 'Which AI model runs each step, and where: Ollama, a hosted provider, Claude Code, or ComfyUI for images and 3D models.' },
  { id: 'gameDesign', label: 'Game Design', icon: 'book', built: true,
    description: 'The core definition of the game: the design document.' },
  { id: 'conceptArt', label: 'Concept art', icon: 'paintcan', built: true,
    description: 'From an entity description to concept art and a T-pose reference.' },
  { id: 'entities3d', label: '3D Entities', icon: 'symbol-namespace', built: true,
    description: 'From the T-pose reference to a textured 3D model with Trellis.2, choosing between generated models.' },
  { id: 'texturing', label: 'Texturing', icon: 'symbol-color', built: true,
    description: 'Gives a 3D model new textures painted from a reference picture, with a workflow you made in ComfyUI.' },
  { id: 'cloth', label: '3D to cloth', icon: 'layers', built: true,
    description: 'Turns a generated 3D model of a piece of cloth into a single-layer mesh for cloth physics, with Blender.' },
  { id: 'rigging', label: 'Rigging', icon: 'person', built: false,
    description: 'Opens a finished 3D model in Rigstep, the separate rigging app, to fit a skeleton and skin weights; the rigged model is stored in the design document.' },
  { id: 'entities2d', label: '2D Entities', icon: 'file-media', built: false,
    description: 'From concept art to animated 2D sprites, packed into sprite sheets.' },
  { id: 'levels', label: 'Level(area)s', icon: 'map', built: false,
    description: 'From level and area descriptions to playable layouts, with a director model and a builder model.' },
  { id: 'music', label: 'Music', icon: 'unmute', built: false,
    description: 'Music for levels and areas, generated in batches with an audio generation model.' },
  { id: 'soundEffects', label: 'Sound Effects', icon: 'megaphone', built: true,
    description: 'From an entity\'s sound effects list to sounds made with Stable Audio, choosing between generated sounds.' },
  { id: 'development', label: 'Development', icon: 'code', built: true,
    description: 'Building the game itself in playable increments, from an implementation plan of small tasks, with placeholder assets until the pipelines provide real ones.' },
];

/**
 * Supplies the menu items to VS Code. A TreeDataProvider answers two questions: which items are
 * there (getChildren) and how each one looks (getTreeItem). This menu is flat, so there are no children.
 */
export class WorkflowMenuProvider implements vscode.TreeDataProvider<Workflow> {
  getChildren(element?: Workflow): Workflow[] {
    return element ? [] : WORKFLOWS;
  }

  getTreeItem(workflow: Workflow): vscode.TreeItem {
    const item = new vscode.TreeItem(workflow.label, vscode.TreeItemCollapsibleState.None);
    item.iconPath = new vscode.ThemeIcon(workflow.icon);
    item.description = workflow.built ? undefined : 'planned';
    item.tooltip = workflow.description;
    item.command = { command: 'brikstep.openWorkflow', title: 'Open', arguments: [workflow.id] };
    return item;
  }
}
