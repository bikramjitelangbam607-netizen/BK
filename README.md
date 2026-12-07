# Emberline

An original two-player browser run-and-gun game. Fight through a refinery, defeat the warden, and bring the surviving squad members to extraction.

## Start on Windows

Install Node.js 20 or newer, extract the ZIP, then double-click Start-Windows.cmd. Keep the server window open. From the host PC, open http://localhost:8080.

For a two-player test on one PC, open the copied invite in a second browser tab. For another device on the same private network, first open the game using the host PC's LAN address, such as http://192.168.1.15:8080, then create the room and send its invite. Windows may ask whether to let Node.js receive connections on private networks.

## Play over the internet

Deploy the extracted folder as a single Node.js web service on a public host. Use Node 20 or newer and the start command `node server.js`. There are no dependencies to install and no build command is needed. The server listens on the host's PORT environment variable or port 8080 if unset. Use /health for health checks. Keep this service on one instance because rooms are stored in memory and expire when empty or after a server restart.

Open the deployment's HTTPS URL, create a private room, and send the invite. Your friend opens the link and selects Join. Select Ready on both devices to start. Invite links from localhost work only on that PC.

## Controls

- Move with A/D or the left/right arrow keys.
- Jump with W or the up arrow.
- Hold Space to fire.
- Touch controls appear on supported devices during play.

Clear all hostiles and reach the extraction gate on the far right. After a victory or defeat, both players can ready up again.
