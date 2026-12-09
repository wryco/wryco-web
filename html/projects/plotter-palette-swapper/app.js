const PALETTE_COLORS = {
    black: "#050407",
    purple: "#5D49D8",
    blue: "#06179C",
    cyan: "#10ACDD",
    green: "#8AC222",
    pink: "#EB29AF",
    red: "#F00933",
    orange: "#F5A773",
    yellow: "#F7D131",
    cardstock: "#F1EEEE"
};

// DOM Elements
const els = {
    paletteStrip: document.getElementById("paletteStrip"),
    dropZone: document.getElementById("dropZone"),
    imageInput: document.getElementById("imageInput"),
    uploadBtn: document.getElementById("uploadBtn"),
    inspectBtn: document.getElementById("inspectBtn"),
    downloadLink: document.getElementById("downloadLink"),
    downloadBtn: document.getElementById("downloadBtn"),

    sourceStatus: document.getElementById("sourceStatus"),
    quantStatus: document.getElementById("quantStatus"),
    swapStatus: document.getElementById("swapStatus"),
    rerollStatus: document.getElementById("rerollStatus"),
    cornersStatus: document.getElementById("cornersStatus"),

    quantizeBtn: document.getElementById("quantizeBtn"),
    swapBtn: document.getElementById("swapBtn"),
    rerollBtn: document.getElementById("rerollBtn"),
    cornersBtn: document.getElementById("cornersBtn"),
    customColorMappings: document.getElementById("customColorMappings"),

    mainCanvas: document.getElementById("mainCanvas"),
    canvasBox: document.getElementById("canvasBox"),
    stageTabs: Array.from(document.querySelectorAll(".stage-tab")),

    fullSizeModal: document.getElementById("fullSizeModal"),
    modalTitle: document.getElementById("modalTitle"),
    modalImage: document.getElementById("modalImage"),
    closeModalBtn: document.getElementById("closeModalBtn")
};

const STAGE_LABELS = {
    source: "Source Image",
    quantized: "Quantized Image (≤10 Colors)",
    swapped: "Swapped Output",
    reroll: "Rerolled Output",
    corners: "Corners Output"
};

// Full-resolution offscreen buffers
const buffers = {
    source: document.createElement("canvas"),
    quantized: document.createElement("canvas"),
    swapped: document.createElement("canvas"),
    reroll: document.createElement("canvas"),
    corners: document.createElement("canvas")
};

const state = {
    activeStage: "source",
    hasSource: false,
    quantized: null,
    swappedAssignedPalette: null,
    hasSwapped: false,
    hasRerolled: false,
    hasCorners: false
};

// Color utilities
function hexToRgb(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16)
    ];
}

function rgbToHex(r, g, b) {
    return "#" + [r, g, b].map(v => v.toString(16).padStart(2, "0")).join("");
}

function colorDistanceSq([r1, g1, b1], [r2, g2, b2]) {
    return (r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2;
}

function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

const paletteRgb = Object.values(PALETTE_COLORS).map(hexToRgb);

// Logging
function log(msg) {
    console.log(msg);
}

// Stage & Preview helpers
function isStageReady(stage) {
    switch (stage) {
        case "source": return state.hasSource;
        case "quantized": return Boolean(state.quantized);
        case "swapped": return state.hasSwapped;
        case "reroll": return state.hasRerolled;
        case "corners": return state.hasCorners;
        default: return false;
    }
}

function updateStageTabs() {
    for (const tab of els.stageTabs) {
        const stage = tab.dataset.stage;
        const ready = isStageReady(stage);
        const isActive = stage === state.activeStage;
        tab.disabled = !ready;
        tab.classList.toggle("active", isActive);
        tab.setAttribute("aria-selected", String(isActive));
    }
}

function renderMainCanvas() {
    const stage = state.activeStage;
    const ready = isStageReady(stage);
    const fullCanvas = buffers[stage];

    if (!ready || !fullCanvas || !fullCanvas.width || !fullCanvas.height) {
        els.mainCanvas.width = 1;
        els.mainCanvas.height = 1;
        els.mainCanvas.getContext("2d").clearRect(0, 0, 1, 1);
        els.canvasBox.classList.add("empty");
        els.inspectBtn.disabled = true;
        els.downloadBtn.disabled = true;
        els.downloadLink.removeAttribute("href");
        return;
    }

    els.mainCanvas.width = fullCanvas.width;
    els.mainCanvas.height = fullCanvas.height;
    const ctx = els.mainCanvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, fullCanvas.width, fullCanvas.height);
    ctx.drawImage(fullCanvas, 0, 0);

    els.canvasBox.classList.remove("empty");
    els.inspectBtn.disabled = false;
    els.downloadLink.href = fullCanvas.toDataURL("image/png");
    els.downloadLink.download = `${stage}.png`;
    els.downloadBtn.disabled = false;
}

function setActiveStage(stage) {
    if (!isStageReady(stage)) return;
    state.activeStage = stage;
    updateStageTabs();
    renderMainCanvas();
}

function openFullSizeModal(label, fullCanvas) {
    if (!fullCanvas.width || !fullCanvas.height) return;
    els.modalTitle.textContent = `${label} — ${fullCanvas.width} × ${fullCanvas.height}px`;
    els.modalImage.src = fullCanvas.toDataURL("image/png");
    els.fullSizeModal.classList.add("open");
}

function closeFullSizeModal() {
    els.fullSizeModal.classList.remove("open");
    els.modalImage.removeAttribute("src");
}

// Quantization
function extractUniqueColors(data, totalPixels) {
    const uniqueMap = new Map();
    const uniquePixels = [];
    const inverseIndices = new Int32Array(totalPixels);

    for (let i = 0; i < totalPixels; i++) {
        const offset = i * 4;
        const r = data[offset];
        const g = data[offset + 1];
        const b = data[offset + 2];
        const key = (r << 16) | (g << 8) | b;

        let idx = uniqueMap.get(key);
        if (idx === undefined) {
            idx = uniquePixels.length;
            uniqueMap.set(key, idx);
            uniquePixels.push([r, g, b]);
        }
        inverseIndices[i] = idx;
    }

    return { uniquePixels, inverseIndices };
}

function countColors(data, totalPixels) {
    const colorCounts = new Map();
    for (let i = 0; i < totalPixels; i++) {
        const offset = i * 4;
        const key = (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2];
        colorCounts.set(key, (colorCounts.get(key) || 0) + 1);
    }

    const bucket = [];
    for (const [key, count] of colorCounts.entries()) {
        bucket.push({
            r: (key >> 16) & 255,
            g: (key >> 8) & 255,
            b: key & 255,
            count
        });
    }
    return bucket;
}

function getChannelRange(bucket) {
    let minR = 255, maxR = 0, minG = 255, maxG = 0, minB = 255, maxB = 0;
    for (let i = 0; i < bucket.length; i++) {
        const c = bucket[i];
        if (c.r < minR) minR = c.r;
        if (c.r > maxR) maxR = c.r;
        if (c.g < minG) minG = c.g;
        if (c.g > maxG) maxG = c.g;
        if (c.b < minB) minB = c.b;
        if (c.b > maxB) maxB = c.b;
    }
    const rRange = maxR - minR;
    const gRange = maxG - minG;
    const bRange = maxB - minB;
    const maxRange = Math.max(rRange, gRange, bRange);
    const channel = maxRange === rRange ? "r" : (maxRange === gRange ? "g" : "b");
    return { maxRange, channel };
}

function splitBucket(bucket, channel) {
    bucket.sort((a, b) => a[channel] - b[channel]);

    let totalWeight = 0;
    for (let i = 0; i < bucket.length; i++) totalWeight += bucket[i].count;

    const halfWeight = totalWeight / 2;
    let runningWeight = 0;
    let splitPos = 1;
    for (let i = 0; i < bucket.length - 1; i++) {
        runningWeight += bucket[i].count;
        if (runningWeight >= halfWeight) {
            splitPos = i + 1;
            break;
        }
    }

    return [bucket.slice(0, splitPos), bucket.slice(splitPos)];
}

function computeCentroids(buckets) {
    return buckets.map(bucket => {
        let rSum = 0, gSum = 0, bSum = 0, countSum = 0;
        for (let i = 0; i < bucket.length; i++) {
            const c = bucket[i];
            rSum += c.r * c.count;
            gSum += c.g * c.count;
            bSum += c.b * c.count;
            countSum += c.count;
        }
        return [
            Math.round(rSum / countSum),
            Math.round(gSum / countSum),
            Math.round(bSum / countSum)
        ];
    });
}

function mapPixelsToCentroids(data, totalPixels, centroids) {
    const quantizedData = new Uint8ClampedArray(data.length);
    const nearestCache = new Map();

    for (let i = 0; i < totalPixels; i++) {
        const offset = i * 4;
        const rgb = [data[offset], data[offset + 1], data[offset + 2]];
        const key = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];

        let centroid = nearestCache.get(key);
        if (!centroid) {
            let minDist = Infinity;
            for (let j = 0; j < centroids.length; j++) {
                const dist = colorDistanceSq(centroids[j], rgb);
                if (dist < minDist) {
                    minDist = dist;
                    centroid = centroids[j];
                }
            }
            nearestCache.set(key, centroid);
        }

        quantizedData[offset] = centroid[0];
        quantizedData[offset + 1] = centroid[1];
        quantizedData[offset + 2] = centroid[2];
        quantizedData[offset + 3] = 255;
    }

    return quantizedData;
}

function medianCutQuantize(data, totalPixels, k) {
    const buckets = [countColors(data, totalPixels)];

    while (buckets.length < k) {
        let bestIdx = -1;
        let widestRange = -1;
        let splitChannel = "r";

        for (let i = 0; i < buckets.length; i++) {
            if (buckets[i].length < 2) continue;
            const { maxRange, channel } = getChannelRange(buckets[i]);
            if (maxRange > widestRange) {
                widestRange = maxRange;
                bestIdx = i;
                splitChannel = channel;
            }
        }

        if (bestIdx === -1) break;

        const bucket = buckets.splice(bestIdx, 1)[0];
        const [left, right] = splitBucket(bucket, splitChannel);
        buckets.push(left, right);
    }

    const centroids = computeCentroids(buckets);
    return mapPixelsToCentroids(data, totalPixels, centroids);
}

// Palette swapping
function renderAssignedPalette(assignedPalette, targetFullCanvas) {
    const { w, h, totalPixels, inverseIndices } = state.quantized;
    targetFullCanvas.width = w;
    targetFullCanvas.height = h;
    const outCtx = targetFullCanvas.getContext("2d");
    const outImgData = outCtx.createImageData(w, h);
    const outData = outImgData.data;

    for (let i = 0; i < totalPixels; i++) {
        const [nr, ng, nb] = assignedPalette[inverseIndices[i]];
        const offset = i * 4;
        outData[offset] = nr;
        outData[offset + 1] = ng;
        outData[offset + 2] = nb;
        outData[offset + 3] = 255;
    }

    outCtx.putImageData(outImgData, 0, 0);
}

function runNearestNeighborSwap() {
    const { uniquePixels } = state.quantized;
    const availablePool = paletteRgb.map(rgb => [...rgb]);
    const assignedPalette = [];

    for (let i = 0; i < uniquePixels.length; i++) {
        const srcRgb = uniquePixels[i];
        let minDist = Infinity;
        let minIdx = 0;

        for (let j = 0; j < availablePool.length; j++) {
            const dist = colorDistanceSq(availablePool[j], srcRgb);
            if (dist < minDist) {
                minDist = dist;
                minIdx = j;
            }
        }

        const chosenRgb = availablePool.splice(minIdx, 1)[0];
        log(`${rgbToHex(...srcRgb)} -> ${rgbToHex(...chosenRgb)}`);
        assignedPalette.push(chosenRgb);
    }

    return assignedPalette;
}

function renderCustomColorMappings() {
    if (!els.customColorMappings || !state.quantized) return;
    els.customColorMappings.innerHTML = "";

    const { uniquePixels } = state.quantized;
    uniquePixels.forEach((srcRgb, i) => {
        const srcHex = rgbToHex(...srcRgb).toUpperCase();
        const defaultTargetHex = state.swappedAssignedPalette
            ? rgbToHex(...state.swappedAssignedPalette[i])
            : srcHex;

        const row = document.createElement("div");
        row.className = "custom-mapping-row";
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.gap = "8px";
        row.style.marginBottom = "6px";

        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.id = `customLock_${i}`;
        checkbox.dataset.index = String(i);

        const srcSwatch = document.createElement("span");
        srcSwatch.style.display = "inline-block";
        srcSwatch.style.width = "16px";
        srcSwatch.style.height = "16px";
        srcSwatch.style.backgroundColor = srcHex;
        srcSwatch.style.border = "1px solid rgba(0,0,0,0.25)";
        srcSwatch.style.borderRadius = "3px";
        srcSwatch.title = `Incoming: ${srcHex}`;

        const label = document.createElement("label");
        label.htmlFor = checkbox.id;
        label.textContent = `${srcHex} →`;
        label.style.fontFamily = "monospace";
        label.style.fontSize = "12px";
        label.style.cursor = "pointer";

        const colorSelect = document.createElement("select");
        colorSelect.id = `customColor_${i}`;
        for (const [name, hex] of Object.entries(PALETTE_COLORS)) {
            const option = document.createElement("option");
            option.value = hex;
            option.textContent = `${name} (${hex})`;
            if (hex.toUpperCase() === defaultTargetHex.toUpperCase()) {
                option.selected = true;
            }
            colorSelect.appendChild(option);
        }
        colorSelect.addEventListener("change", () => {
            checkbox.checked = true;
        });

        row.appendChild(checkbox);
        row.appendChild(srcSwatch);
        row.appendChild(label);
        row.appendChild(colorSelect);
        els.customColorMappings.appendChild(row);
    });
}

function getCustomColorOverrides() {
    const overrides = new Map();
    if (!els.customColorMappings || !state.quantized) return overrides;

    const { uniquePixels } = state.quantized;
    for (let i = 0; i < uniquePixels.length; i++) {
        const checkbox = document.getElementById(`customLock_${i}`);
        const colorInput = document.getElementById(`customColor_${i}`);
        if (checkbox && checkbox.checked && colorInput) {
            overrides.set(i, colorInput.value);
        }
    }
    return overrides;
}

function runRerollSwap(customOverrides) {
    const { uniquePixels } = state.quantized;
    const availablePool = shuffleArray(paletteRgb.map(rgb => [...rgb]));
    const assignedPalette = new Array(uniquePixels.length);

    for (let i = 0; i < uniquePixels.length; i++) {
        const srcRgb = uniquePixels[i];

        if (customOverrides.has(i)) {
            const customHex = customOverrides.get(i);
            assignedPalette[i] = hexToRgb(customHex);
            log(`${rgbToHex(...srcRgb)} -> ${customHex.toUpperCase()} (custom)`);
            continue;
        }

        if (availablePool.length === 0) {
            log(`Warning: Pool exhausted at ${rgbToHex(...srcRgb)}, keeping color.`);
            assignedPalette[i] = [...srcRgb];
            continue;
        }

        const chosenRgb = availablePool.pop();
        log(`${rgbToHex(...srcRgb)} -> ${rgbToHex(...chosenRgb)}`);
        assignedPalette[i] = chosenRgb;
    }

    return assignedPalette;
}

// Add corners (color-key pixels sorted by frequency ascending)
function addCornersToBuffer(sourceCanvas, targetFullCanvas) {
    const w = sourceCanvas.width;
    const h = sourceCanvas.height;
    const srcCtx = sourceCanvas.getContext("2d");
    const imgData = srcCtx.getImageData(0, 0, w, h);
    const data = imgData.data;

    // Count unique colors in image
    const colorCounts = new Map();
    const totalPixels = w * h;
    for (let i = 0; i < totalPixels; i++) {
        const offset = i * 4;
        const key = (data[offset] << 16) | (data[offset + 1] << 8) | data[offset + 2];
        colorCounts.set(key, (colorCounts.get(key) || 0) + 1);
    }

    // Sort unique colors by frequency ascending
    const sortedColors = Array.from(colorCounts.entries())
        .sort((a, b) => a[1] - b[1])
        .map(([key]) => [(key >> 16) & 255, (key >> 8) & 255, key & 255]);

    const setPixel = (x, y, [r, g, b]) => {
        if (x < 0 || x >= w || y < 0 || y >= h) return;
        const offset = (y * w + x) * 4;
        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = 255;
    };

    for (let i = 0; i < sortedColors.length; i++) {
        const color = sortedColors[i];
        // Top-left row and column
        setPixel(i, 0, color);
        setPixel(0, i, color);
        // Bottom-right row and column
        setPixel(w - 1 - i, h - 1, color);
        setPixel(w - 1, h - 1 - i, color);
    }

    targetFullCanvas.width = w;
    targetFullCanvas.height = h;
    targetFullCanvas.getContext("2d").putImageData(imgData, 0, 0);
    return sortedColors.length;
}

// Stage reset helpers
function resetCorners(statusText = "Waiting") {
    state.hasCorners = false;
    els.cornersBtn.disabled = true;
    els.cornersStatus.textContent = statusText;
}

function resetSwappedAndReroll() {
    state.swappedAssignedPalette = null;
    state.hasSwapped = false;
    state.hasRerolled = false;

    els.rerollBtn.disabled = true;
    els.rerollStatus.textContent = "Waiting";
    if (els.customColorMappings) {
        els.customColorMappings.innerHTML = "";
    }
    resetCorners();
}

function handleFileUpload(file) {
    if (!file || !file.type.startsWith("image/")) return;

    const reader = new FileReader();
    reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
            state.hasSource = true;
            state.quantized = null;

            buffers.source.width = img.width;
            buffers.source.height = img.height;
            buffers.source.getContext("2d").drawImage(img, 0, 0);

            resetSwappedAndReroll();

            els.quantizeBtn.disabled = false;
            els.swapBtn.disabled = true;

            els.sourceStatus.textContent = `${img.width}×${img.height}`;
            els.quantStatus.textContent = "Ready";
            els.swapStatus.textContent = "Waiting";

            setActiveStage("source");

            log(`[1] Loaded ${file.name} (${img.width}x${img.height})`);
        };
        img.src = event.target.result;
    };
    reader.readAsDataURL(file);
}

// Initialize palette strip
for (const [name, hexVal] of Object.entries(PALETTE_COLORS)) {
    const swatch = document.createElement("div");
    swatch.className = "swatch";
    swatch.style.backgroundColor = hexVal;
    swatch.title = `${name}: ${hexVal}`;
    els.paletteStrip.appendChild(swatch);
}

// Stage tab switching
for (const tab of els.stageTabs) {
    tab.addEventListener("click", () => {
        setActiveStage(tab.dataset.stage);
    });
}

// Modal triggers
function openCurrentStageModal() {
    const stage = state.activeStage;
    if (!isStageReady(stage)) return;
    openFullSizeModal(STAGE_LABELS[stage], buffers[stage]);
}

els.inspectBtn.addEventListener("click", openCurrentStageModal);
els.canvasBox.addEventListener("click", (e) => {
    if (e.target === els.mainCanvas || (e.target === els.canvasBox && !els.canvasBox.classList.contains("empty"))) {
        openCurrentStageModal();
    }
});
els.uploadBtn.addEventListener("click", () => els.imageInput.click());

els.closeModalBtn.addEventListener("click", closeFullSizeModal);
els.fullSizeModal.addEventListener("click", (e) => {
    if (e.target === els.fullSizeModal) closeFullSizeModal();
});
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && els.fullSizeModal.classList.contains("open")) {
        closeFullSizeModal();
    }
});

// Drag-and-drop & click upload handlers
els.dropZone.addEventListener("click", () => els.imageInput.click());
els.dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        els.imageInput.click();
    }
});
els.dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    els.dropZone.classList.add("dragover");
});
els.dropZone.addEventListener("dragleave", () => {
    els.dropZone.classList.remove("dragover");
});
els.dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    els.dropZone.classList.remove("dragover");
    handleFileUpload(e.dataTransfer.files[0]);
});
els.imageInput.addEventListener("change", (e) => {
    handleFileUpload(e.target.files[0]);
});

// Step 2: Quantize Image
els.quantizeBtn.addEventListener("click", () => {
    if (!state.hasSource) return;

    const w = buffers.source.width;
    const h = buffers.source.height;
    const imgData = buffers.source.getContext("2d").getImageData(0, 0, w, h);
    const totalPixels = w * h;

    let workingData = imgData.data;
    let { uniquePixels, inverseIndices } = extractUniqueColors(workingData, totalPixels);

    log(`[Step 2] Detected ${uniquePixels.length} unique colors.`);

    buffers.quantized.width = w;
    buffers.quantized.height = h;
    const quantCtx = buffers.quantized.getContext("2d");

    if (uniquePixels.length > paletteRgb.length) {
        log(`[Step 2] Quantizing down to ${paletteRgb.length} colors via Median Cut...`);
        workingData = medianCutQuantize(workingData, totalPixels, paletteRgb.length);
        quantCtx.putImageData(new ImageData(workingData, w, h), 0, 0);

        ({ uniquePixels, inverseIndices } = extractUniqueColors(workingData, totalPixels));
        log(`[Step 2] Quantized to ${uniquePixels.length} colors.`);
        els.quantStatus.textContent = `Quantized to ${uniquePixels.length} colors`;
    } else {
        quantCtx.putImageData(imgData, 0, 0);
        log(`[Step 2] Image already has ≤${paletteRgb.length} colors.`);
        els.quantStatus.textContent = `${uniquePixels.length} colors (no reduction needed)`;
    }

    state.quantized = { w, h, totalPixels, uniquePixels, inverseIndices };

    resetSwappedAndReroll();
    els.swapBtn.disabled = false;
    els.swapStatus.textContent = "Ready";
    setActiveStage("quantized");
});

// Step 3: Swap into Target Palette
els.swapBtn.addEventListener("click", () => {
    if (!state.quantized) return;

    log("[3] Mapping quantized colors to nearest palette entries...");
    const assignedPalette = runNearestNeighborSwap();
    state.swappedAssignedPalette = assignedPalette;

    renderAssignedPalette(assignedPalette, buffers.swapped);

    state.hasSwapped = true;
    els.rerollBtn.disabled = false;
    els.swapStatus.textContent = "Swapped";
    els.rerollStatus.textContent = "Ready";
    renderCustomColorMappings();
    resetCorners("Ready (from swapped)");
    els.cornersBtn.disabled = false;
    setActiveStage("swapped");
    log("[3] Swapped output ready.");
});

// Step 4: Reroll Palette Mapping
els.rerollBtn.addEventListener("click", () => {
    if (!state.quantized || !state.swappedAssignedPalette) return;

    const customOverrides = getCustomColorOverrides();
    log(`[4] Rerolling palette (${customOverrides.size} custom override(s))...`);
    const assignedPalette = runRerollSwap(customOverrides);

    renderAssignedPalette(assignedPalette, buffers.reroll);

    state.hasRerolled = true;
    els.rerollStatus.textContent = "Rerolled";
    resetCorners("Ready (from rerolled)");
    els.cornersBtn.disabled = false;
    setActiveStage("reroll");
    log("[4] Rerolled output ready.");
});

// Step 5: Add Corners
els.cornersBtn.addEventListener("click", () => {
    if (!state.hasSwapped && !state.hasRerolled) return;

    const useRerolled = state.hasRerolled;
    const sourceCanvas = useRerolled ? buffers.reroll : buffers.swapped;
    const sourceLabel = useRerolled ? "rerolled" : "swapped";

    const colorCount = addCornersToBuffer(sourceCanvas, buffers.corners);

    state.hasCorners = true;
    els.cornersStatus.textContent = `${colorCount} colors (${sourceLabel})`;
    setActiveStage("corners");
    log(`[5] Added ${colorCount} corner pixels from ${sourceLabel} image.`);
});
