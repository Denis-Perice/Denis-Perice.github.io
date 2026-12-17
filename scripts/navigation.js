const header = document.getElementById("header");
const links = [...header.querySelectorAll("a")];
const home = links[0];
const siteTitle = document.title;
const localFile = location.protocol === "file:";
let request;

// Keep the section files as the source, and use shareable URLs for navigation.
for (const link of links) {
    link.dataset.source = link.href;
    const url = new URL(location.href);
    url.hash = "";
    if (link === home) url.searchParams.delete("t");
    else url.searchParams.set("t", link.dataset.tab);
    link.href = url.href;
}

function showSection() {
    const tab = new URLSearchParams(location.search).get("t");
    const link = links.find(item => item.dataset.tab === tab) || home;
    header.querySelector("[aria-current]")?.removeAttribute("aria-current");
    link.setAttribute("aria-current", "page");
    document.title = link === home ? siteTitle : `${link.textContent} - ${siteTitle}`;

    // Local files cannot reliably fetch one another. Let the browser load the page.
    if (localFile) {
        const frame = document.createElement("iframe");
        frame.title = link.textContent;
        frame.src = link.dataset.source;
        document.querySelector("main").replaceWith(frame);
    } else {
        loadContent(link.dataset.source);
    }
}

async function loadContent(source) {
    const main = document.querySelector("main");
    request?.abort();
    request = new AbortController();
    main.setAttribute("aria-busy", "true");
    try {
        const response = await fetch(source, { signal: request.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const page = new DOMParser().parseFromString(await response.text(), "text/html");
        const content = page.querySelector("main");
        if (!content) throw new Error("Missing page content");
        main.replaceWith(content);
        displayAge();
        window.scrollTo(0, 0);
    } catch (error) {
        if (error.name === "AbortError") return;
        main.removeAttribute("aria-busy");
        const fallback = document.createElement("a");
        fallback.href = source;
        fallback.textContent = "Open the section directly";
        main.replaceChildren("This section could not be loaded. ", fallback);
    }
}

if (!localFile) {
    header.addEventListener("click", event => {
        const link = event.target.closest("a");
        if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (link.href !== location.href) history.pushState(null, "", link.href);
        showSection();
    });
    window.addEventListener("popstate", showSection);
}

showSection();
