'use strict';
const { app, ipcMain } = require('electron');
const shared = require('../app/shared.cjs');
const { dlog } = require('../app/debug-log.cjs');
const { gameWindowExists } = require('../app/win32.cjs');
const overlays = require('../windowing/overlays.cjs');
const { connectDiscord } = require('./discord-pipe.cjs');
const { RichPresence } = require('./rich-presence.cjs');
const { DISCORD_APP_ID } = require('./discord-app.cjs');

let presence = null;

// Development: another application can be tried without editing the code.
const appId = () => (!app.isPackaged && process.env.GDE_DISCORD_APP_ID) || DISCORD_APP_ID;

function registerDiscordIpc() {
  presence = new RichPresence({
    appId: appId(),
    connect: connectDiscord,
    enabled: () => shared.config?.discord?.presence === true,
    // null = could not check: the page's own "game not found" still applies.
    gameOpen: () => gameWindowExists() !== false,
    onStatus: (st) => overlays.send(shared.mainWin, 'discord:status', st),
    log: dlog,
  });
  ipcMain.handle('discord:status', () => presence.status());
  ipcMain.on('discord:presence', (e, raw) => {
    if (e.sender === shared.mainWin?.webContents) presence.set(raw);
  });
}

const discordConfigChanged = () => presence?.update();
const stopDiscord = () => presence?.stop();

module.exports = { registerDiscordIpc, discordConfigChanged, stopDiscord };
