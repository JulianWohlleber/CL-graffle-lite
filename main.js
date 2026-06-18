const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#FAFAFA',
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.loadFile('index.html');

  const template = [
    {
      label: 'Graffle Lite',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        {
          label: 'New',
          accelerator: 'CmdOrCtrl+N',
          click: () => mainWindow.webContents.send('menu-action', 'new')
        },
        {
          label: 'Open...',
          accelerator: 'CmdOrCtrl+O',
          click: async () => {
            const result = await dialog.showOpenDialog(mainWindow, {
              filters: [{ name: 'Graffle Lite', extensions: ['graffle'] }]
            });
            if (!result.canceled && result.filePaths.length > 0) {
              const data = fs.readFileSync(result.filePaths[0], 'utf-8');
              mainWindow.webContents.send('file-opened', data, result.filePaths[0]);
            }
          }
        },
        {
          label: 'Save',
          accelerator: 'CmdOrCtrl+S',
          click: () => mainWindow.webContents.send('menu-action', 'save')
        },
        {
          label: 'Save As...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => mainWindow.webContents.send('menu-action', 'save-as')
        },
        { type: 'separator' },
        {
          label: 'Export as PNG...',
          accelerator: 'CmdOrCtrl+Shift+E',
          click: () => mainWindow.webContents.send('menu-action', 'export-png')
        },
        {
          label: 'Export as SVG...',
          click: () => mainWindow.webContents.send('menu-action', 'export-svg')
        },
        { type: 'separator' },
        {
          label: 'Print...',
          accelerator: 'CmdOrCtrl+P',
          click: () => mainWindow.webContents.print()
        }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => mainWindow.webContents.send('menu-action', 'undo') },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Shift+Z', click: () => mainWindow.webContents.send('menu-action', 'redo') },
        { type: 'separator' },
        { label: 'Cut', accelerator: 'CmdOrCtrl+X', click: () => mainWindow.webContents.send('menu-action', 'cut') },
        { label: 'Copy', accelerator: 'CmdOrCtrl+C', click: () => mainWindow.webContents.send('menu-action', 'copy') },
        { label: 'Paste', accelerator: 'CmdOrCtrl+V', click: () => mainWindow.webContents.send('menu-action', 'paste') },
        { label: 'Duplicate', accelerator: 'CmdOrCtrl+D', click: () => mainWindow.webContents.send('menu-action', 'duplicate') },
        { type: 'separator' },
        { label: 'Select All', accelerator: 'CmdOrCtrl+A', click: () => mainWindow.webContents.send('menu-action', 'select-all') },
        { label: 'Delete', accelerator: 'Backspace', click: () => mainWindow.webContents.send('menu-action', 'delete') }
      ]
    },
    {
      label: 'Arrange',
      submenu: [
        { label: 'Bring to Front', accelerator: 'CmdOrCtrl+Alt+F', click: () => mainWindow.webContents.send('menu-action', 'bring-front') },
        { label: 'Send to Back', accelerator: 'CmdOrCtrl+Alt+B', click: () => mainWindow.webContents.send('menu-action', 'send-back') },
        { label: 'Bring Forward', accelerator: 'CmdOrCtrl+Shift+F', click: () => mainWindow.webContents.send('menu-action', 'bring-forward') },
        { label: 'Send Backward', accelerator: 'CmdOrCtrl+Shift+B', click: () => mainWindow.webContents.send('menu-action', 'send-backward') },
        { type: 'separator' },
        { label: 'Group', accelerator: 'CmdOrCtrl+Shift+G', click: () => mainWindow.webContents.send('menu-action', 'group') },
        { label: 'Ungroup', accelerator: 'CmdOrCtrl+Shift+U', click: () => mainWindow.webContents.send('menu-action', 'ungroup') },
        { type: 'separator' },
        { label: 'Align Left', click: () => mainWindow.webContents.send('menu-action', 'align-left') },
        { label: 'Align Center', click: () => mainWindow.webContents.send('menu-action', 'align-center') },
        { label: 'Align Right', click: () => mainWindow.webContents.send('menu-action', 'align-right') },
        { label: 'Align Top', click: () => mainWindow.webContents.send('menu-action', 'align-top') },
        { label: 'Align Middle', click: () => mainWindow.webContents.send('menu-action', 'align-middle') },
        { label: 'Align Bottom', click: () => mainWindow.webContents.send('menu-action', 'align-bottom') },
        { type: 'separator' },
        { label: 'Distribute Horizontally', click: () => mainWindow.webContents.send('menu-action', 'distribute-h') },
        { label: 'Distribute Vertically', click: () => mainWindow.webContents.send('menu-action', 'distribute-v') },
        { type: 'separator' },
        { label: 'Auto Layout', accelerator: 'CmdOrCtrl+Shift+D', click: () => mainWindow.webContents.send('menu-action', 'auto-layout') }
      ]
    },
    {
      label: 'View',
      submenu: [
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+=', click: () => mainWindow.webContents.send('menu-action', 'zoom-in') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: () => mainWindow.webContents.send('menu-action', 'zoom-out') },
        { label: 'Zoom to Fit', accelerator: 'CmdOrCtrl+Shift+0', click: () => mainWindow.webContents.send('menu-action', 'zoom-fit') },
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: () => mainWindow.webContents.send('menu-action', 'zoom-100') },
        { type: 'separator' },
        { label: 'Toggle Grid', accelerator: 'CmdOrCtrl+Shift+\\', click: () => mainWindow.webContents.send('menu-action', 'toggle-grid') },
        { label: 'Toggle Snap to Grid', accelerator: 'CmdOrCtrl+\\', click: () => mainWindow.webContents.send('menu-action', 'toggle-snap') },
        { label: 'Toggle Rulers', accelerator: 'CmdOrCtrl+R', click: () => mainWindow.webContents.send('menu-action', 'toggle-rulers') },
        { type: 'separator' },
        { label: 'Toggle Inspector', accelerator: 'CmdOrCtrl+Shift+I', click: () => mainWindow.webContents.send('menu-action', 'toggle-inspector') },
        { label: 'Toggle Layers', accelerator: 'CmdOrCtrl+L', click: () => mainWindow.webContents.send('menu-action', 'toggle-layers') },
        { type: 'separator' },
        { label: 'Toggle Full Screen', accelerator: 'CmdOrCtrl+Shift+F', role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'toggleDevTools' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'close' }
      ]
    }
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

ipcMain.handle('save-file', async (event, data, filePath) => {
  if (filePath) {
    fs.writeFileSync(filePath, data);
    return filePath;
  }
  const result = await dialog.showSaveDialog(mainWindow, {
    filters: [{ name: 'Graffle Lite', extensions: ['graffle'] }]
  });
  if (!result.canceled) {
    fs.writeFileSync(result.filePath, data);
    return result.filePath;
  }
  return null;
});

ipcMain.handle('export-png', async (event, dataUrl) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    filters: [{ name: 'PNG Image', extensions: ['png'] }]
  });
  if (!result.canceled) {
    const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
    fs.writeFileSync(result.filePath, Buffer.from(base64Data, 'base64'));
    return result.filePath;
  }
  return null;
});

ipcMain.handle('export-svg', async (event, svgData) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    filters: [{ name: 'SVG Image', extensions: ['svg'] }]
  });
  if (!result.canceled) {
    fs.writeFileSync(result.filePath, svgData);
    return result.filePath;
  }
  return null;
});
