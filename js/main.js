// Starts the app and connects the pieces together.

import { Network } from './network.js';
import { Lobby } from './lobby.js';
import { LobbyUI } from './lobbyUI.js';
import { Game } from './game.js';
import { initMenu } from './menu.js';
import { soloSettings, initSoloOptions, openSoloSetup } from './solotest.js';
import { $, showScreen, toast } from './ui.js';
import { initWardrobe } from './wardrobe.js';
import { initSettings } from './settingsUI.js';
import './music.js';
import { initLobbyList } from './lobbylist.js';

const network = new Network();
const lobby = new Lobby(network);

// Leave the match AND the lobby (back to the multiplayer menu).
function leaveToMenu() {
  const wasSolo = lobby.solo;
  game.stop();
  lobby.leave();
  showScreen(wasSolo ? 'main' : 'multiplayer');
}

// After a match: go back to the same lobby.
function returnToLobby() {
  if (lobby.solo) {                   // solo test has no lobby: go to the main menu
    leaveToMenu();
  } else if (lobby.isHost) {
    lobby.returnToLobby();            // also sends everyone back (see onReturnToLobby)
  } else {
    game.stop();
    lobby.localReturn();
    lobbyUI.render();
    showScreen('lobby');
  }
}

const game = new Game($('#game-canvas'), {
  net: network,
  // solo and HOST: PLAY AGAIN restarts at once with everybody still in the room.
  // Clients: the button says "I'm ready" and the match starts when the host presses it (or when all are ready).
  onPlayAgain: () => {
    if (lobby.solo) lobby.restartMatch();
    else if (lobby.isHost) { if (lobby.matchOver) lobby.restartMatch(); }   // ignore a double click
    else lobby.toggleReady();
  },
  onReturn: returnToLobby,
  onMatchOver: () => { if (!lobby.solo) lobby.startRematchVote(); },
  getReady: () => lobby.rematchInfo(),
});
const lobbyUI = new LobbyUI(lobby, { onLeave: leaveToMenu });

lobby.onChange = () => {
  lobbyUI.render();
  if (game.running) game.syncRoster(lobby.players); // someone left mid-match
};

lobby.onStart = (players) => {
  $('#btn-return-lobby').textContent = lobby.solo ? 'MAIN MENU' : 'RETURN TO LOBBY';
  showScreen('game');
  game.start(players, lobby.localId, lobby.isHost);
};

lobby.onRejoin = (oldId, newId) => game.rejoin(oldId, newId);
lobby.onGameMessage = (from, msg) => game.onMessage(from, msg);

lobby.onReturnToLobby = () => {
  game.stop();
  lobbyUI.render();
  showScreen('lobby');
};

lobby.onClosed = (reason) => {
  game.stop();
  showScreen('multiplayer');
  toast(reason);
};

$('#btn-leave-match').addEventListener('click', leaveToMenu);

async function joinLobby(code, name) {
  await lobby.joinLobby(code, name);
  lobbyUI.render();
  showScreen('lobby');
  toast(network.via === 'local' ? 'Connected on the local network' : 'Connected online');
}

initSoloOptions();
initWardrobe();
initSettings();
initMenu({
  onSolo: (name) => openSoloSetup(() => lobby.startSolo(name, soloSettings.bots)),
  onCreate: async (name) => {
    await lobby.createLobby(name, $('#create-public').checked && !$('#create-public-row').hidden);
    lobbyUI.render();
    showScreen('lobby');
    toast(network.via === 'local' ? 'Connected on the local network' : 'Connected online');
  },
  onJoin: joinLobby,
});
initLobbyList({ onJoin: joinLobby });

// For testing only: open the page with ?debug to reach the game from the browser console.
if (new URLSearchParams(location.search).has('debug')) window.__dontfall = { game, lobby };
