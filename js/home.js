// The home page: the large picture shows whichever listing the pointer or the keyboard is on.
const items = [...document.querySelectorAll('.hm-item')];
const covers = [...document.querySelectorAll('.hm-frame img')];

function show(item) {
  for (const other of items) other.classList.toggle('is-on', other === item);
  for (const img of covers) img.classList.toggle('is-on', img.dataset.cover === item.dataset.cover);
}

for (const item of items) {
  item.addEventListener('pointerenter', () => show(item));
  item.addEventListener('focus', () => show(item));
}
show(items[0]);
