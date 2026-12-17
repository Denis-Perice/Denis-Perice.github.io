// Each script contains one compressed tile and also works when opened from disk.
const phaseData = (() => {
    if (typeof phaseGrid === "undefined") return;
    const dataURL = new URL(".", document.getElementById("grid-data").src);
    const grid = phaseGrid;
    const size = grid.tileSize;
    const columns = Math.ceil(grid.x.length / size);
    const amplitudes = grid.cutoff + 1;
    const samples = grid.source.length;
    const stride = amplitudes + 2 * samples;
    const cache = new Map();
    const pending = new Map();

    async function inflate(encoded) {
        const binary = atob(encoded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
        return new Response(stream).arrayBuffer();
    }

    async function unpack(id, encoded) {
        const buffer = await inflate(encoded);
        const width = Math.min(size, grid.x.length - id % columns * size);
        const height = Math.min(size, grid.mu.length - Math.floor(id / columns) * size);
        const count = width * height;
        if (buffer.byteLength !== count * (6 + stride) * 8) throw new Error("Invalid tile size");
        const values = new Float64Array(buffer, 0, count * 6);
        return { width, values, planes: new Uint8Array(buffer, values.byteLength) };
    }

    function loadTile(id) {
        if (cache.has(id)) {
            const tile = cache.get(id);
            cache.delete(id);
            cache.set(id, tile);
            return tile;
        }
        if (pending.has(id)) return pending.get(id);

        const script = document.createElement("script");
        script.src = new URL(`tiles/${id}.js?v=${grid.version}`, dataURL);
        const task = new Promise((resolve, reject) => {
            script.onload = () => {
                if (script.payload) resolve(unpack(id, script.payload));
                else reject(new Error("Grid and tile versions do not match"));
            };
            script.onerror = () => reject(new Error("Cannot load grid tile " + id));
            document.head.append(script);
        }).then(tile => {
            cache.set(id, tile);
            // Bound memory even when a visitor traverses the entire map.
            if (cache.size > 8) cache.delete(cache.keys().next().value);
            return tile;
        }).finally(() => {
            pending.delete(id);
            script.remove();
        });
        pending.set(id, task);
        return task;
    }

    // Invert the exporter's byte shuffle, zigzag and differences on the IEEE-754
    // bits, without rounding the samples or unpacking every other cell.
    function series(planes, start, count) {
        const bits = new BigUint64Array(count);
        const bytes = new Uint8Array(bits.buffer);
        const planeLength = planes.length / 8;
        for (let b = 0; b < 8; b++) {
            const offset = b * planeLength + start;
            for (let i = 0; i < count; i++) bytes[8*i + b] = planes[offset + i];
        }
        for (let i = 0; i < count; i++) {
            bits[i] = (bits[i] >> 1n) ^ -(bits[i] & 1n);
        }
        for (let pass = 0; pass < grid.differenceOrder; pass++) {
            for (let i = 1; i < count; i++) bits[i] += bits[i-1];
        }
        return new Float64Array(bits.buffer);
    }

    async function read(row, col) {
        const id = Math.floor(row / size) * columns + Math.floor(col / size);
        const { width, values, planes } = await loadTile(id);
        const index = (row % size) * width + col % size;
        const [rho, alpha, fraction, energy, m, minimum] = values.subarray(index * 6, index * 6 + 6);
        const offset = index * stride;
        const curve = series(planes, offset + amplitudes + samples, samples);
        const baseline = curve[0];
        for (let i = 0; i < curve.length; i++) curve[i] -= baseline;
        return {
            J: grid.x[col], mu: grid.mu[row], rho, alpha, fraction, energy, m, minimum,
            phase: rho === 0 ? "vacuum" : alpha === 0 ? "MI" : "SF",
            psi: series(planes, offset, amplitudes),
            response: series(planes, offset + amplitudes, samples),
            shifted: curve
        };
    }

    return { read, map: async () => new Uint16Array(await inflate(grid.map)) };
})();

function registerPhaseTile(id, version, payload) {
    const script = document.currentScript;
    if (version === phaseGrid.version && new URL(script.src).pathname.endsWith(`/tiles/${id}.js`)) {
        script.payload = payload;
    }
}
