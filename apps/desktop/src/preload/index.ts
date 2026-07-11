import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('writersBlock', Object.freeze({}));
