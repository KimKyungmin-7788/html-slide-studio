import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../engine/fonts.css';
import './app.css';
import { Editor } from './Editor.tsx';
import { Home } from './Home.tsx';

// 주소 #발표이름 이면 편집 화면, 없으면 처음 화면
const nameFromHash = () => decodeURIComponent(location.hash.slice(1));

function App() {
  const [name, setName] = useState(nameFromHash);
  useEffect(() => {
    const f = () => setName(nameFromHash());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return name ? <Editor key={name} name={name} /> : <Home />;
}

createRoot(document.getElementById('root')!).render(<App />);
