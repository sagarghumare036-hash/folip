import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { CH, type FolioApi, type Result } from '@shared/ipc'

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, ...args)) as Result<T>
  if (!result.ok) throw new Error(result.error)
  return result.data
}

const api: FolioApi = {
  pickFiles: () => call(CH.pickFiles),
  pathForFile: (file) => webUtils.getPathForFile(file),
  addFiles: (paths) => call(CH.addFiles, paths),
  listBooks: () => call(CH.listBooks),
  removeBook: (id) => call(CH.removeBook, id),
  updateBook: (id, patch) => call(CH.updateBook, id, patch),
  readBookFile: (id) => call(CH.readFile, id),
  getProgress: (id) => call(CH.getProgress, id),
  saveProgress: (id, progress) => call(CH.saveProgress, id, progress),
  getSettings: () => call(CH.getSettings),
  saveSettings: (settings) => call(CH.saveSettings, settings),
  openExternal: (url) => call(CH.openExternal, url)
}

contextBridge.exposeInMainWorld('api', api)
