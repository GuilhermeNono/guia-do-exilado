'use strict';
// The "Application ID" of the app in the Discord Developer Portal comes from app-id.local.json, which git ignores:
// { "id": "..." }. It goes inside the installer, and Discord shows it to whoever sees the activity: kept out of
// the repository, but not a secret. Without the file the Rich Presence option shows as unavailable.
function readAppId(load = () => require('./app-id.local.json')) {
  try {
    const id = load()?.id;
    return typeof id === 'string' && /^\d{17,20}$/.test(id) ? id : '';
  } catch {
    return '';
  }
}

module.exports = { DISCORD_APP_ID: readAppId(), readAppId };
