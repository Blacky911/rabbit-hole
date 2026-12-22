// The phone's "Rabbits" app: breed profiles and short articles about rabbits. One article (from grandpa's
// notebook) quietly tells where he hid a box of Magnum shells – it reads like the others on purpose.
import { L, num } from '../core/L';
import { BREEDS, BREED_ORDER, endAge, refWeight } from '../data/breeds';
import { h } from '../ui/dom';
import type { Game } from './game';

interface Article {
  icon: string;
  cs: string;
  en: string;
  bodyCs: string;
  bodyEn: string;
}

const ARTICLES: Article[] = [
  {
    icon: '⚖️',
    cs: 'Co je jatečná výtěžnost?',
    en: 'What is the dressing percentage?',
    bodyCs: 'Podíl hmotnosti jatečně upraveného těla z živé hmotnosti před porážkou, v procentech. U masných králíků se pohybuje zhruba mezi 50 a 60 %. Záleží na plemeni, věku, výživě i na tom, co se do jatečného těla počítá (hlava, ledviny, játra).',
    bodyEn: 'The carcass weight as a share of the live weight before slaughter, in percent. Meat rabbits are roughly between 50 and 60 %. It depends on the breed, age, feeding and on what counts as carcass (head, kidneys, liver).',
  },
  {
    icon: '🦷',
    cs: 'Zuby, které nepřestanou růst',
    en: 'Teeth that never stop growing',
    bodyCs: 'Řezáky i stoličky králíků rostou celý život. Proto potřebují hodně sena – hrubá vláknina zuby obrušuje. Bez ní se zuby přerostou a králík přestane žrát.',
    bodyEn: "A rabbit's incisors and molars grow all its life. That is why they need plenty of hay – the coarse fibre grinds the teeth down. Without it the teeth overgrow and the rabbit stops eating.",
  },
  {
    icon: '🔄',
    cs: 'Proč králík požírá vlastní bobky',
    en: 'Why rabbits eat their own droppings',
    bodyCs: 'Cékotrofie: v noci vylučuje měkké „noční bobky“ ze slepého střeva, plné vitamínů skupiny B a bílkovin z bakterií, a hned je sní. Je to normální a pro zdraví nutné.',
    bodyEn: 'Caecotrophy: at night it passes soft "night droppings" from the caecum, full of B vitamins and bacterial protein, and eats them straight away. It is normal and necessary for its health.',
  },
  {
    icon: '🤢',
    cs: 'Králík neumí zvracet',
    en: 'Rabbits cannot vomit',
    bodyCs: 'Silný svěrač žaludku to nedovolí. Co sní, musí projít celým trávicím traktem – proto je důležité čerstvé, nezplesnivělé krmivo a pozvolné změny krmné dávky.',
    bodyEn: 'A strong stomach sphincter does not allow it. Whatever it eats must pass the whole gut – which is why feed must be fresh, never mouldy, and changes to the ration slow.',
  },
  {
    icon: '🌲',
    cs: 'Z dědova zápisníku: smrčky',
    en: "From grandpa's notebook: spruces",
    bodyCs: 'Smrkové větvičky jsem dával králíkům v zimě na okus – mají je rádi a brousí si o ně zuby. Na zahradě jsem k tomu vysadil čtyři zakrslé smrčky u plotu. A co nemá najít liška, soused ani vnuci, dávám do špičky toho třetího. Kdo chce, musí vyskočit.',
    bodyEn: 'In winter I gave the rabbits spruce twigs to gnaw – they love them and they wear their teeth down. For that I planted four dwarf spruces by the fence. And whatever the fox, the neighbour and the grandkids must not find, I put in the top of the third one. Whoever wants it has to jump.',
  },
  {
    icon: '🍼',
    cs: 'Březost a mláďata',
    en: 'Pregnancy and kits',
    bodyCs: 'Králice je březí asi 31 dní. Mláďata se rodí holá, slepá a hluchá; oči otevírají kolem 10. dne. Matka je kojí jen jednou nebo dvakrát denně, zato velmi tučným mlékem.',
    bodyEn: 'A doe is pregnant for about 31 days. Kits are born naked, blind and deaf; their eyes open around day 10. The mother nurses them only once or twice a day, but with very rich milk.',
  },
  {
    icon: '🌡️',
    cs: 'Horko je horší než mráz',
    en: 'Heat is worse than frost',
    bodyCs: 'Králík se nepotí a teplo odvádí hlavně ušima. Zimu v suchém a nevětrném kotci zvládne dobře, ale nad zhruba 28 °C mu hrozí úpal. Ve výkrmu v horku také klesá příjem krmiva i přírůstek.',
    bodyEn: 'Rabbits do not sweat; they shed heat mainly through their ears. They cope well with cold in a dry, draught-free hutch, but above roughly 28 °C they risk heatstroke. In the heat feed intake and gains drop as well.',
  },
];

export class RabbitInfo {
  private open: number | null = null;
  private tab: 'breeds' | 'facts' = 'facts';

  constructor(private g: Game) {
    g.hud.phoneApps.push({
      id: 'rabbits',
      icon: '🐰',
      color: '#c2577a',
      name: () => L('Králíci', 'Rabbits'),
      visible: () => !g.arena,
      render: (el) => this.render(el),
    });
  }

  private render(el: HTMLDivElement): void {
    el.classList.add('ph-info');
    const tabs = h('div', 'ph-tabs', undefined, el);
    const tb = (id: 'breeds' | 'facts', txt: string) => {
      const b = h('button', this.tab === id ? 'fsel' : '', txt, tabs);
      b.onclick = () => {
        this.tab = id;
        this.open = null;
        this.g.hud.refresh();
      };
    };
    tb('facts', L('📰 Zajímavosti', '📰 Articles'));
    tb('breeds', L('🧬 Plemena', '🧬 Breeds'));
    if (this.tab === 'facts') {
      ARTICLES.forEach((a, i) => {
        const card = h('div', `ph-art ${this.open === i ? 'open' : ''}`, undefined, el);
        const hd = h('button', 'hd', `${a.icon} ${L(a.cs, a.en)}`, card);
        hd.onclick = () => {
          this.open = this.open === i ? null : i;
          this.g.hud.refresh();
        };
        if (this.open === i) h('div', 'bd', L(a.bodyCs, a.bodyEn), card);
      });
      return;
    }
    for (const id of BREED_ORDER) {
      const b = BREEDS[id];
      const card = h('div', 'ph-art open', undefined, el);
      h('div', 'hd', L(b.nameCs, b.nameEn), card).style.fontWeight = '800';
      h('div', 'bd', L(b.descCs, b.descEn), card);
      const end = endAge(b);
      h('div', 'bd small', `${L('Porážka', 'Slaughter')} ~${end} ${L('dní', 'days')} · ${num(refWeight(b, end))} g · ${L('výtěžnost', 'dressing')} ${num(b.dp, 1)} %`, card);
    }
  }
}
