import Script from "next/script";

const THEME_INIT = `(function(){try{var t=localStorage.getItem('rusinvest-theme');var theme=t==='dark'?'dark':'light';var r=document.documentElement;r.classList.remove('light','dark');r.classList.add(theme);r.setAttribute('data-theme',theme)}catch(e){document.documentElement.classList.add('light')}})();`;

export function ThemeScript() {
  return (
    <Script id="theme-init" strategy="beforeInteractive">
      {THEME_INIT}
    </Script>
  );
}
