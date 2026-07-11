import { contextBridge, ipcRenderer } from 'electron';

import { createDesktopBridge } from './desktop-bridge.js';

contextBridge.exposeInMainWorld('writersBlock', createDesktopBridge(ipcRenderer));
