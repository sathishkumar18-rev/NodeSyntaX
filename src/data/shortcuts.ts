export interface ShortcutGroup {
  title: string;
  items: Array<{ keys: string; description: string }>;
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Layout & Editing',
    items: [
      { keys: 'Ctrl + G', description: 'Arrange selected nodes neatly (or all on tab)' },
      { keys: 'Ctrl + Shift + G', description: 'Arrange entire active flow tab neatly' },
      { keys: 'Ctrl + H', description: 'Arrange nodes compactly with equal spacing' },
      { keys: 'Arrow keys', description: 'Nudge selected nodes by one step (20px)' },
      { keys: 'Shift + Arrow', description: 'Nudge selected nodes by 60px' },
      { keys: 'Ctrl + A', description: 'Select all nodes on current tab' },
      { keys: 'Ctrl + C', description: 'Copy selected nodes' },
      { keys: 'Ctrl + X', description: 'Cut selected nodes' },
      { keys: 'Ctrl + V', description: 'Paste copied nodes' },
      { keys: 'Ctrl + J', description: 'Duplicate selected nodes in place' },
      { keys: 'Delete / Backspace', description: 'Delete selected nodes or wire' },
    ],
  },
  {
    title: 'History & Runtime',
    items: [
      { keys: 'Ctrl + Z', description: 'Undo last edit' },
      { keys: 'Ctrl + Y / Ctrl + Shift + Z', description: 'Redo edit' },
      { keys: 'Ctrl + D', description: 'Deploy flows' },
      { keys: 'Ctrl + S', description: 'Save & deploy flows' },
      { keys: 'Ctrl + Enter', description: 'Trigger selected Inject node' },
    ],
  },
  {
    title: 'View, Search & Panels',
    items: [
      { keys: 'Ctrl + F / Ctrl + K', description: 'Focus Filter nodes search box' },
      { keys: 'Ctrl + P', description: 'Toggle Show Details on nodes' },
      { keys: 'Ctrl + B', description: 'Toggle Properties / Debug sidebar' },
      { keys: 'Ctrl + L', description: 'Clear Debug log' },
      { keys: 'Ctrl + + / Ctrl + =', description: 'Zoom in canvas' },
      { keys: 'Ctrl + -', description: 'Zoom out canvas' },
      { keys: 'Ctrl + 0', description: 'Fit / reset canvas view' },
      { keys: 'Ctrl + I', description: 'Open Import flows modal' },
      { keys: 'Ctrl + E', description: 'Export selected or active flow JSON' },
      { keys: 'Ctrl + / (or F1)', description: 'Open this Keyboard Shortcuts guide' },
      { keys: 'Escape', description: 'Close modal or clear selection' },
    ],
  },
];
