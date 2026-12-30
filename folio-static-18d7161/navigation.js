(() => {

const items = [...document.querySelectorAll('nav a[href^="#"]')];
const sections = items.map(a => document.querySelector(a.hash));
const nav = document.querySelector('nav');
function sync(){
  const edge = nav.getBoundingClientRect().bottom + 34;
  let index = 0;
  for (let i = 1; i < sections.length; i++){
    if (sections[i].getBoundingClientRect().top <= edge) index = i;
  }
  if (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 3){
    const requested = items.findIndex(a => a.hash === location.hash);
    index = requested > 0 && sections[requested].getBoundingClientRect().top >= edge - 40
      ? requested : items.length - 1;
  }
  items.forEach((a,i) => {
    const value = String(i===index);
    if (a.getAttribute('aria-current') !== value) a.setAttribute('aria-current',value);
  });
}
let pending=false;
function schedule(){
  if(pending)return;
  pending=true;
  requestAnimationFrame(()=>{ pending=false; sync(); });
}
for(const event of ['scroll','hashchange','resize','pageshow'])addEventListener(event,schedule,{passive:true});
if('ResizeObserver' in window)new ResizeObserver(schedule).observe(document.body);
sync();
})();
