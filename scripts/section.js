function displayAge() {
    const birthday = document.getElementById("bday");
    if (!birthday) return;

    const [year, month, day] = birthday.dataset.birthday.split("-").map(Number);
    const today = new Date();
    const thisYearsBirthday = new Date(today.getFullYear(), month - 1, day);
    const age = today.getFullYear() - year - (today < thisYearsBirthday ? 1 : 0);
    birthday.textContent = `${age} years old, `;
}

// A section opened on its own or in the local preview has its own document.
if (!document.querySelector("nav")) {
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = "styles/style.css";
    const base = document.createElement("base");
    base.target = "_top";
    document.head.append(style, base);
    displayAge();
}
