// Each script contains one compressed tile and also works when opened from disk.
const phaseData = (() => {
    if (typeof phaseGrid === "undefined") return;
    const dataURL = new URL(".", document.getElementById("grid-data").src);
    const grid = phaseGrid;
    const size = grid.tileSize;
    const columns = Math.ceil(grid.x.length / size);
    const rows = Math.ceil(grid.mu.length / size);
    const tileCount = columns * rows;
    const amplitudes = grid.cutoff + 1;
    const samples = grid.source.length;
    const stride = amplitudes + 2 * samples;

    // Keep the entire export when it fits. Otherwise keep a moving neighborhood
    // sized for full tiles, including at least the one the visitor selected.
    const budget = 192 * 1024 * 1024;
    const bytesPerPoint = (6 + stride) * Float64Array.BYTES_PER_ELEMENT;
    const tileBytes = Math.min(size, grid.x.length) * Math.min(size, grid.mu.length) * bytesPerPoint;
    const capacity = grid.x.length * grid.mu.length * bytesPerPoint <= budget
        ? tileCount : Math.max(1, Math.floor(budget / tileBytes));
    const maxBackground = Math.min(2, capacity - 1);
    const cache = new Map();
    const pending = new Map();
    let focus, neighborhood, queue, scheduled = false, selection = 0;

    function decodeBase64(encoded) {
        if (Uint8Array.fromBase64) return Uint8Array.fromBase64(encoded);
        const binary = atob(encoded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes;
    }

    async function inflate(encoded) {
        const bytes = decodeBase64(encoded);
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
        return new Response(stream).arrayBuffer();
    }

    async function unpack(id, encoded) {
        const buffer = await inflate(encoded);
        const width = Math.min(size, grid.x.length - id % columns * size);
        const height = Math.min(size, grid.mu.length - Math.floor(id / columns) * size);
        const count = width * height;
        if (buffer.byteLength !== count * bytesPerPoint) throw new Error("Invalid tile size");
        const values = new Float64Array(buffer, 0, count * 6);
        return { width, values, planes: new Uint8Array(buffer, values.byteLength) };
    }

    // Breadth-first traversal orders tiles by distance without sorting a large grid.
    function prioritize(id) {
        focus = id;
        if (cache.size === tileCount) return;
        const order = new Set([id]);
        for (const tile of order) {
            if (order.size >= capacity) break;
            const col = tile % columns;
            if (col > 0) order.add(tile - 1);
            if (col + 1 < columns) order.add(tile + 1);
            if (tile >= columns) order.add(tile - columns);
            if (tile + columns < tileCount) order.add(tile + columns);
        }
        const nearest = Array.from(order).slice(0, capacity);
        neighborhood = new Set(nearest);
        queue = nearest.filter(key => key !== id && !cache.has(key) && !pending.has(key)).reverse();
        if (capacity < tileCount) {
            for (const key of cache.keys()) {
                if (!neighborhood.has(key)) cache.delete(key);
            }
        }
    }

    async function fetchTile(id) {
        const script = document.createElement("script");
        script.src = new URL(`tiles/${id}.js?v=${grid.version}`, dataURL);
        script.fetchPriority = id === focus ? "high" : "low";
        try {
            await new Promise((resolve, reject) => {
                script.onload = resolve;
                script.onerror = () => reject(new Error("Cannot load grid tile " + id));
                document.head.append(script);
            });
            if (!script.payload) throw new Error("Grid and tile versions do not match");
            if (!neighborhood.has(id)) return null;
            const tile = await unpack(id, script.payload);
            if (neighborhood.has(id)) cache.set(id, tile);
            return tile;
        } finally {
            script.remove();
        }
    }

    function loadTile(id) {
        if (!pending.has(id)) {
            const request = fetchTile(id).finally(() => {
                pending.delete(id);
                schedule();
            });
            pending.set(id, request);
        }
        return pending.get(id);
    }

    // Yield to painting between batches. Keep one request slot for the pointer.
    function schedule() {
        if (scheduled || !queue.length || pending.size >= maxBackground || !cache.has(focus)) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            while (queue.length && pending.size < maxBackground && cache.has(focus)) {
                // A failed prefetch is retried when that tile is selected.
                loadTile(queue.pop()).catch(() => {});
            }
        });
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
        const current = ++selection;
        const id = Math.floor(row / size) * columns + Math.floor(col / size);
        if (focus !== id) prioritize(id);
        // Fast pointer sweeps must not queue a download for every crossed tile.
        if (!cache.has(id) && !pending.has(id) && pending.size > maxBackground) {
            await Promise.race(pending.values()).catch(() => {});
            if (current !== selection) return null;
        }
        const tile = cache.get(id) || await loadTile(id);
        if (current !== selection) return null;
        schedule();
        const { width, values, planes } = tile;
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
