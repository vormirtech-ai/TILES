import { render } from 'preact';
import { App as CapApp } from '@capacitor/app';
import { init, useStore, setOnChange, exportData } from './db.js';
import { useNav, tab, back, Icon, Toasts, Busy, ConfirmHost, toast } from './ui.jsx';
import { HomeScreen, ItemsScreen, MoreScreen } from './screens/misc.jsx';
import { BillsScreen, BillView, BillEdit } from './screens/bills.jsx';
import { PartiesScreen, PartyView } from './screens/parties.jsx';
import { saveFile, isNative } from './native.js';
import './fonts.css';
import './styles.css';
import './paper.css';

const SCREENS = {
  home: HomeScreen, bills: BillsScreen, parties: PartiesScreen, items: ItemsScreen, more: MoreScreen,
  bill: BillView, 'bill-edit': BillEdit, party: PartyView,
};
const TABS = [['home', 'Home', 'home'], ['bills', 'Bills', 'bills'], ['parties', 'Parties', 'users'], ['items', 'Items', 'box'], ['more', 'More', 'more']];

function App() {
  const s = useStore();
  const nav = useNav();
  if (!s.ready) return <div class="boot">Star Billing</div>;
  const top = nav.stack[nav.stack.length - 1];
  const Screen = SCREENS[top.name] || HomeScreen;
  const isRoot = nav.stack.length === 1;
  return (
    <>
      <main key={nav.stack.length + top.name + JSON.stringify(top.params || {})}><Screen {...(top.params || {})} /></main>
      {isRoot && (
        <nav class="tabbar" aria-label="Main">
          {TABS.map(([k, l, i]) => (
            <button class={nav.tab === k ? 'on' : ''} aria-current={nav.tab === k ? 'page' : undefined} onClick={() => tab(k)}>
              <Icon n={i} s={22} /><span>{l}</span>
            </button>
          ))}
        </nav>
      )}
      <ConfirmHost /><Busy /><Toasts />
    </>
  );
}

render(<App />, document.getElementById('app'));
init().catch((e) => { document.getElementById('app').textContent = 'Could not open storage: ' + e.message; });

// Android back button: close sheet → previous screen → home → exit
let lastBack = 0;
CapApp.addListener?.('backButton', () => {
  if (back()) return;
  if (Date.now() - lastBack < 1800) CapApp.exitApp();
  else { lastBack = Date.now(); toast('Press back again to exit'); }
}).catch?.(() => {});

// Automatic local copy after changes (phone only)
if (isNative()) {
  setOnChange(async () => {
    try { await saveFile(JSON.stringify(exportData()), 'auto-backup.json', 'application/json', { text: true }); } catch (e) { console.warn('auto-backup', e); }
  });
}
