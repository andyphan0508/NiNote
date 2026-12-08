import { lazy, type ComponentType } from 'react';
import type { Route } from './lib/store';
import BackupView from './views/BackupView';
import CollectionsView from './views/CollectionsView';
import ProjectsView from './views/ProjectsView';
import RecoveryView from './views/RecoveryView';
import SearchView from './views/SearchView';
import TasksView from './views/TasksView';
import WelcomeView from './views/WelcomeView';
import DashboardView from './views/DashboardView';
import SettingsView from './views/SettingsView';

// the block editor, calendar and graph are the heavy parts of the bundle: load them on first use
const DocView = lazy(() => import('./views/DocView'));
const CalendarView = lazy(() => import('./views/CalendarView'));
const GraphView = lazy(() => import('./views/GraphView'));

export const views: { [K in Route['name']]: ComponentType<{ route: Extract<Route, { name: K }> }> } = {
  welcome: WelcomeView,
  doc: DocView,
  search: SearchView,
  tasks: TasksView,
  projects: ProjectsView,
  collections: CollectionsView,
  backups: BackupView,
  recovery: RecoveryView,
  dashboard: DashboardView,
  calendar: CalendarView,
  graph: GraphView,
  settings: SettingsView,
};
