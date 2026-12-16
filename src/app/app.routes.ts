import { Routes } from '@angular/router';
import { App } from './app';
import { Config } from './config';

export const routes: Routes = [
  { path: '', component: App },
  { path: 'cau-hinh', component: Config },
];
