
const audio = document.getElementById("audio");

const playBtn = document.getElementById("playBtn");
const playIcon = document.getElementById("playIcon");
const seek = document.getElementById("seek");
const volume = document.getElementById("volume");

const currentTimeEl = document.getElementById("currentTime");
const durationEl = document.getElementById("duration");
const statusText = document.getElementById("statusText");

// ==========================================
// CONFIGURACIÓN
// ==========================================

const POINTS = 180;

let audioContext;
let analysers = [];
let dataArrays = [];
let started = false;

let profileL = [];
let profileR = [];

let embers = [];

let globalBass = 0;

// Ajustes visuales
const FIRE_CONFIG = {
    basePosition: 0.96,
    maxHeight: 0.76,
    sensitivity: 1.65,
    movement: 0.035,
    layers: 7
};

// Colores de las capas, de exterior a interior.
const FIRE_COLORS = [
    [5, 100, 35, 65],
    [10, 100, 55, 75],
    [15, 100, 75, 85],
    [22, 100, 90, 90],
    [30, 100, 100, 95],
    [38, 90, 100, 95],
    [46, 80, 100, 100]
];

// ==========================================
// AUDIO ESTÉREO
// ==========================================

function setupAudio() {

    if (started) return;

    const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

    audioContext = new AudioContextClass();

    const source =
        audioContext.createMediaElementSource(audio);

    const splitter =
        audioContext.createChannelSplitter(2);

    const merger =
        audioContext.createChannelMerger(2);

    const left = audioContext.createAnalyser();
    const right = audioContext.createAnalyser();

    [left, right].forEach(analyser => {
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.72;
        analyser.minDecibels = -85;
        analyser.maxDecibels = -15;
    });

    source.connect(splitter);

    splitter.connect(left, 0);
    splitter.connect(right, 1);

    // Reconstrucción estéreo.
    left.connect(merger, 0, 0);
    right.connect(merger, 0, 1);

    merger.connect(audioContext.destination);

    analysers = [left, right];

    dataArrays = analysers.map(
        a => new Uint8Array(a.frequencyBinCount)
    );

    started = true;
}

// ==========================================
// REPRODUCTOR
// ==========================================

async function togglePlayback() {

    try {

        setupAudio();

        if (audioContext.state === "suspended") {
            await audioContext.resume();
        }

        if (audio.paused) {

            await audio.play();

            playIcon.textContent = "Ⅱ";
            statusText.textContent = "STEREO ACTIVE";

        } else {

            audio.pause();

            playIcon.textContent = "▶";
            statusText.textContent = "PAUSED";

        }

    } catch (error) {

        console.error(error);
        statusText.textContent = "AUDIO ERROR";

    }
}

playBtn.addEventListener("click", togglePlayback);

audio.addEventListener("ended", () => {
    playIcon.textContent = "▶";
    statusText.textContent = "FINISHED";
});

audio.addEventListener("loadedmetadata", () => {
    durationEl.textContent = formatTime(audio.duration);
});

audio.addEventListener("timeupdate", () => {

    currentTimeEl.textContent =
        formatTime(audio.currentTime);

    if (
        Number.isFinite(audio.duration) &&
        audio.duration > 0 &&
        !seek.matches(":active")
    ) {

        seek.value =
            audio.currentTime / audio.duration * 1000;

    }

});

seek.addEventListener("input", () => {

    if (Number.isFinite(audio.duration)) {

        audio.currentTime =
            seek.value / 1000 * audio.duration;

    }

});

volume.addEventListener("input", () => {
    audio.volume = Number(volume.value);
});

audio.volume = Number(volume.value);

function formatTime(seconds) {

    if (!Number.isFinite(seconds)) return "0:00";

    const m = Math.floor(seconds / 60);

    const s = Math.floor(seconds % 60)
        .toString()
        .padStart(2, "0");

    return `${m}:${s}`;
}

// ==========================================
// ANÁLISIS FFT
// ==========================================

function readAudio() {

    if (!started) {
        return {
            left: [],
            right: [],
            bassL: 0,
            bassR: 0
        };
    }

    analysers.forEach((analyser, i) => {
        analyser.getByteFrequencyData(dataArrays[i]);
    });

    return {
        left: dataArrays[0],
        right: dataArrays[1],

        bassL: average(dataArrays[0], 0, 12),
        bassR: average(dataArrays[1], 0, 12)
    };
}

function average(data, start, end) {

    let sum = 0;

    for (let i = start; i < end; i++) {
        sum += data[i] || 0;
    }

    return sum / (end - start) / 255;
}

// ==========================================
// INICIALIZACIÓN
// ==========================================

function setup() {

    const canvas = createCanvas(
        windowWidth,
        windowHeight
    );

    canvas.parent("visualizer");

    pixelDensity(
        Math.min(window.devicePixelRatio || 1, 2)
    );

    colorMode(HSB, 360, 100, 100, 100);

    noStroke();

    profileL = Array(POINTS).fill(0.08);
    profileR = Array(POINTS).fill(0.08);

    for (let i = 0; i < 120; i++) {
        embers.push(createEmber(true));
    }
}

function windowResized() {

    resizeCanvas(windowWidth, windowHeight);

}

// ==========================================
// CONSTRUIR PERFIL DE FRECUENCIAS
// ==========================================

function getFrequency(data, position) {

    if (!data || data.length === 0) {
        return 0.025;
    }

    // Distribución logarítmica de frecuencias.
    // Los graves ocupan más espacio visual.
    const index = Math.floor(
        1 + Math.pow(position, 1.65) * 185
    );

    const value = (data[index] || 0) / 255;

    return Math.pow(value, 0.78);
}

function updateProfiles() {

    const sound = readAudio();

    const bass = (sound.bassL + sound.bassR) / 2;

    globalBass = lerp(globalBass, bass, 0.12);

    for (let i = 0; i < POINTS; i++) {

        const position = i / (POINTS - 1);

        const valueL = getFrequency(
            sound.left,
            position
        );

        const valueR = getFrequency(
            sound.right,
            position
        );

        // Cada mitad mantiene su propio historial.
        profileL[i] = lerp(
            profileL[i],
            valueL,
            0.20
        );

        profileR[i] = lerp(
            profileR[i],
            valueR,
            0.20
        );
    }

}

// ==========================================
// PERFIL DE FUEGO CONTINUO
// ==========================================

function getFireHeight(position, layer, side) {

    const profile = side === 0 ? profileL : profileR;

    const index = Math.floor(
        position * (POINTS - 1)
    );

    const current = profile[index];

    const time = frameCount * FIRE_CONFIG.movement;

    // Movimiento orgánico constante.
    const organic =
        noise(
            position * 8,
            time + layer * 0.3 + side * 10
        );

    const flicker =
        sin(
            frameCount * 0.055 +
            position * 35 +
            layer * 2
        );

    // Variación por capa.
    const layerFactor = 1 - layer * 0.085;

    const audioHeight =
        current *
        FIRE_CONFIG.sensitivity;

    const bassHeight =
        globalBass * 0.7;

    const movement =
        organic * 0.20 +
        flicker * 0.055;

    const total =
        0.06 +
        audioHeight +
        bassHeight +
        movement;

    return constrain(
        total * layerFactor,
        0.025,
        1
    );

}

// ==========================================
// DIBUJAR UNA CAPA DE FUEGO
// ==========================================

function drawFireLayer(layer) {

    const color = FIRE_COLORS[layer];

    const baseY =
        height * FIRE_CONFIG.basePosition;

    const maxHeight =
        height * FIRE_CONFIG.maxHeight;

    fill(
        color[0],
        color[1],
        color[2],
        color[3]
    );

    beginShape();

    // Curva izquierda.
    curveVertex(0, baseY);
    curveVertex(0, baseY);

    // PERFIL COMPLETO: IZQUIERDA + DERECHA.
    for (let i = 0; i <= POINTS * 2; i++) {

        let x;
        let position;
        let side;

        if (i <= POINTS) {

            side = 0;

            position = i / POINTS;

            x = position * width * 0.5;

        } else {

            side = 1;

            position = (i - POINTS) / POINTS;

            x = width * 0.5 + position * width * 0.5;

        }

        // Transición suave entre canales en el centro.
        let fireHeight = getFireHeight(
            position,
            layer,
            side
        );

        if (i > POINTS - 4 && i < POINTS + 4) {

            const blend = constrain(
                (i - (POINTS - 4)) / 8,
                0,
                1
            );

            const leftIndex = POINTS - 1;
            const rightIndex = 0;

            const leftValue =
                getFireHeight(1, layer, 0);

            const rightValue =
                getFireHeight(0, layer, 1);

            fireHeight = lerp(
                leftValue,
                rightValue,
                blend
            );

        }

        // Altura final.
        let y =
            baseY - fireHeight * maxHeight;

        // Diferencias orgánicas entre picos.
        const distortion =
            noise(
                x * 0.008,
                frameCount * 0.018 + layer * 4
            );

        y -= distortion * height * 0.055;

        vertex(x, y);

    }

    // Cerrar la figura en la base.
    vertex(width, baseY);
    vertex(0, baseY);

    endShape(CLOSE);

}

// ==========================================
// RESPLANDOR INFERIOR
// ==========================================

function drawGlow() {

    blendMode(ADD);

    for (let i = 8; i >= 0; i--) {

        fill(
            25 + i * 2,
            100,
            100,
            2.5
        );

        ellipse(
            width / 2,
            height * 0.98,
            width * (0.55 + i * 0.12),
            height * (0.08 + i * 0.025)
        );

    }

    blendMode(BLEND);

}

// ==========================================
// BRASAS
// ==========================================

function createEmber(initial = false) {

    return {

        x: random(width),

        y: initial
            ? random(height * 0.45, height)
            : height * random(0.88, 0.98),

        vx: random(-0.7, 0.7),
        vy: random(-0.6, -2),

        size: random(1, 3.5),

        life: initial ? random(0.2, 1) : 1,

        hue: random(18, 42)

    };

}

function drawEmbers() {

    blendMode(ADD);

    if (random() < 0.6 + globalBass * 2) {
        embers.push(createEmber());
    }

    for (let i = embers.length - 1; i >= 0; i--) {

        const p = embers[i];

        p.x += p.vx;
        p.y += p.vy;

        p.x += sin(
            frameCount * 0.025 + p.y * 0.01
        ) * 0.4;

        p.life -= 0.004;

        fill(
            p.hue,
            90,
            100,
            p.life * 90
        );

        circle(
            p.x,
            p.y,
            p.size
        );

        if (p.life <= 0 || p.y < 0) {
            embers.splice(i, 1);
        }

    }

    blendMode(BLEND);

}

// ==========================================
// DIBUJO PRINCIPAL
// ==========================================

function draw() {

    background(8, 80, 3);

    updateProfiles();

    // Resplandor ambiental.
    drawGlow();

    // Fuego: exterior a interior.
    for (
        let layer = 0;
        layer < FIRE_CONFIG.layers;
        layer++
    ) {

        drawFireLayer(layer);

    }

    // Partículas.
    drawEmbers();

}
