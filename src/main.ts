import './styles.css';

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) {
  throw new Error('App root element not found');
}

app.innerHTML = `
  <main class="shell">
    <p class="eyebrow">Guess the Meme</p>
    <h1>Coming soon</h1>
    <p class="lead">
      A fast, single-player game. A meme clip starts blurred and sharpens over
      ten seconds — guess it before time runs out.
    </p>
    <p class="note">Twelve rounds, four answers, one high score. Check back soon.</p>
  </main>
`;
