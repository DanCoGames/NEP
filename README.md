# NUST CBNET Practice & Test App (GitHub-Ready Multi-File Version)

A classic, zero-dependency clone of the official NUST Computer Based Entry Test (CBNET) portal for **Mathematics** and **Physics** preparation.

Works **both** directly offline (double-click `index.html`) **and** hosted on GitHub Pages (e.g., `https://dancogames.github.io/cbnet-prep/`) with zero CORS issues because each topic file loads as a `.js` script.

## Folder Structure

```text
cbnet-prep/
├── index.html                  # Main Menu, Exam UI, Results & Modals
├── style.css                   # Classic NUST CBNET styling
├── app.js                      # Timer, SVG clock, Save -> Review logic, Admin
└── data/
    ├── bank-loader.js          # Initializes window.CBNET_DATA
    ├── math-matrices.js        # 132 MCQs — Matrices & Determinants
    ├── math-quadratics.js      # 15 MCQs — Quadratic Equations (Starter Set)
    ├── math-complex.js         # 15 MCQs — Complex Numbers (Starter Set)
    └── physics-starter.js      # 30 MCQs — Circular Motion & SHM (Starter Set)
```

## Features

- **Exact CBNET Exam Layout:** Outer `#003399` frame, green subject title, monospace question/option boxes, live remaining timer + ticking analog SVG clock, and all 9 beveled toolbar buttons (`Save`, `Next`, `Prev`, `Review`, `Next Section`, `Prev Section`, `First`, `Last`, `Help`).
- **Strict Save -> Review Rule:** Selecting an option alone does NOT save it. The `Review` button stays disabled until you click `Save` on that MCQ with no unsaved changes pending.
- **Difficulty Mix & Per-Topic Selection:** Pull randomly by Easy/Medium/Hard OR expand **Customize exact MCQ count per topic** to pick exact counts from each chapter.
- **Question Navigator Popup:** Click the blue square icon beside `Marks: 1` to jump to any question grouped by subject.
- **Admin Panel (`admin123`):** Bulk import `.json` batches into browser `localStorage`, add single MCQs, export full bank, or convert any pasted JSON directly into a downloadable `data/*.js` file for GitHub.

## Adding More Topic Files to GitHub

1. Open `index.html` and click **Admin** in the footer (password: `admin123`).
2. Paste or upload your `.json` batch under **Bulk Import JSON**, pick the default Subject / Topic / Difficulty, and click **Download as GitHub .js File**.
3. Save the downloaded `.js` file inside `data/` (for example, `data/math-quadratics-full.js`).
4. Add one `<script>` line right before `<script src="app.js"></script>` in `index.html`:
   ```html
   <script src="data/math-quadratics-full.js"></script>
   ```
5. Commit and push to your GitHub Pages repo.

## Notes on Included Data

- `data/math-matrices.js` contains all **132 MCQs** from your uploaded Matrices & Determinants sheet, with verified fixes for 6 items (`mat_12`, `mat_30`, `mat_51`, `mat_102`, `mat_118`, `mat_127`).
- `data/math-quadratics.js`, `data/math-complex.js`, and `data/physics-starter.js` currently contain verified starter sets (15, 15, and 30 MCQs) ready to be replaced once you upload/extract your full chapter PDFs.
