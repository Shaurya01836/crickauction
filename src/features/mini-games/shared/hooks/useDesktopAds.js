import { useEffect, useState } from 'react';

export default function useDesktopAds() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px) and (pointer: fine)');
    const update = () => setVisible(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return visible;
}
