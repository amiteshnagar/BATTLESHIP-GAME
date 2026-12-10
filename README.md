# Battleship — Naval Command

A modern, tactical browser-based **Battleship** strategy game built with pure **HTML5**, **CSS3**, and **Vanilla JavaScript** — featuring a naval command interface, manual & randomized fleet deployment, touch & mouse controls, procedural Web Audio sound effects, and an intelligent Hunt-and-Target computer AI opponent.

---

## Screenshots

| Main Menu | Fleet Deployment |
| :---: | :---: |
| ![Main Menu](assets/images/screenshot-menu.png) | ![Fleet Deployment](assets/images/screenshot-deploy.png) |

| Active Battle | Match Result |
| :---: | :---: |
| ![Active Battle](assets/images/screenshot-battle.png) | ![Match Result](assets/images/screenshot-result.png) |

---

## Features

- **4 Complete Game Screens & Modals:**
  - **Main Menu** with custom SVG naval emblem, Start Game, How to Play manual, and persistent Sound On/Off toggle.
  - **Fleet Deployment** with live valid/invalid hover & touch-drag previews, ship rotation (`Rotate` button, `R` key, or right-click), `Randomize`, `Reset Fleet`, and click-to-reposition.
  - **Active Battle** featuring side-by-side 10×10 Player Ocean Grid and Enemy Radar Grid, live turn indicator, combat log, hit/miss/sunk animations, ship-sunk alert banners, and real-time Player & Enemy telemetry.
  - **Game Result Screen** displaying Victory/Defeat status, final tactical score, total shots, hits, accuracy percentage, remaining ships, `Inspect Boards` mode, `Play Again`, and `Return to Main Menu`.
- **Smart Computer AI Opponent (Offline):**
  - Hunt-and-Target targeting algorithm using checkerboard parity during exploration and orthogonal/collinear axis tracking once a ship is hit.
  - Never attacks the same cell twice and cleanly tracks multi-ship hits until each vessel is sunk.
- **Responsive Design:** Adapts cleanly across desktop, tablet, and mobile viewports (`375px`+ with zero horizontal overflow).
- **Zero External Dependencies:** Runs directly in any modern browser offline or online with browser-generated Web Audio API sound effects (plus original `.wav` sound assets in `assets/sounds/`).
- **Safe State & Confirmation Guard:** Custom confirmation dialog before restarting or exiting an active match, duplicate-shot prevention, and full post-game action locking.

---

## Technologies Used

- **HTML5** — Semantic markup and accessible ARIA grid/dialog roles
- **CSS3** — CSS Custom Properties, CSS Grid, Flexbox, keyframe animations, responsive media queries
- **Vanilla JavaScript (ES6+)** — Modular IIFE architecture, Web Audio API synthesizer, Hunt & Target AI
- **Git & GitHub** — Version control and hosting

---

## Project Folder Structure

```text
BATTLESHIP-GAME/
│
├── index.html
├── css/
│   └── style.css
├── js/
│   └── script.js
├── assets/
│   ├── images/
│   │   ├── favicon.svg
│   │   ├── naval-emblem.svg
│   │   ├── screenshot-menu.png
│   │   ├── screenshot-deploy.png
│   │   ├── screenshot-battle.png
│   │   └── screenshot-result.png
│   └── sounds/
│       ├── defeat.wav
│       ├── fire.wav
│       ├── hit.wav
│       ├── miss.wav
│       ├── place.wav
│       ├── sunk.wav
│       └── victory.wav
├── README.md
└── .gitignore
```

---

## Installation & Running Locally

No build tools, package managers, or backend servers are required.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/amiteshnagar/BATTLESHIP-GAME.git
   cd BATTLESHIP-GAME
   ```
2. **Launch the game:**
   - Open `index.html` directly in any modern web browser (Chrome, Edge, Firefox, Safari), **or**
   - Serve locally with Python:
     ```bash
     python -m http.server 8080
     ```
     Then visit `http://localhost:8080` in your browser.

---

## How to Play

1. Click **Start Game** from the Main Menu.
2. **Deploy your 5 warships** onto your 10×10 ocean grid (`A–J`, `1–10`):
   - **Desktop:** Hover over cells to preview placement, click to deploy, and press `R` or right-click (or click **Rotate**) to toggle Horizontal/Vertical orientation.
   - **Mobile / Touch:** Tap a cell directly or drag your finger across the grid to preview and release to deploy.
   - Use **Randomize** for instant tactical placement or **Reset Fleet** to clear the board.
3. Click **Start Battle** once all 5 ships are placed.
4. Click or tap coordinates on the **Enemy Radar Grid** to fire salvos. Monitor hits, misses, sunk notifications, and live telemetry until one fleet is completely destroyed.

---

## Ship Details

| Ship | Size (Cells) |
| :--- | :---: |
| Carrier | 5 |
| Battleship | 4 |
| Cruiser | 3 |
| Submarine | 3 |
| Destroyer | 2 |
| **Total Fleet** | **17 cells** |

---

## Game Rules

- Each commander deploys all **5 ships** (17 total grid cells) horizontally or vertically within the 10×10 grid without overlapping or extending past board boundaries.
- Players alternate taking one shot per turn against unexplored enemy coordinates.
- A **Hit** damages that hull segment; a **Miss** marks open water.
- When all cells of a ship are hit, the vessel is **Sunk** and its name is announced.
- The first player to sink all **5 opposing ships** wins the match.

---

## Future Improvements

- Difficulty selector (Standard Hunt vs. Probabilistic Heatmap AI)
- Local match history / high-score leaderboard
- Pass-and-play or WebRTC peer-to-peer multiplayer mode
- Optional salvo mode (multiple shots per turn based on surviving ships)

---

## Author

**Amitesh Nagar**  
GitHub: [https://github.com/amiteshnagar](https://github.com/amiteshnagar)
