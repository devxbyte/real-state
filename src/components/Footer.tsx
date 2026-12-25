import { Scroll } from "./motion";

export function Footer() {
  return (
    <Scroll as="footer" mode="enter" className="overflow-clip bg-ink px-5 pt-16 text-mist md:px-10">
      <div className="grid gap-8 md:grid-cols-2">
        <p className="max-w-[26rem] text-xl text-white">A 22-storey garden tower in the middle of Jaipur. <a className="underline underline-offset-4" href="#top">Back to the building</a></p>
        <div className="max-w-[38rem] space-y-3">
          <p>Savan is a demonstration project. The building, prices and availability are fictional, and nothing here is an offer for sale.</p>
          <p>The tower and the city around it were designed and rendered for this site. Some furniture models and textures are CC0 works from <a className="underline underline-offset-4 hover:text-white" href="https://polyhaven.com">Poly Haven</a>.</p>
          <p><a className="underline underline-offset-4 hover:text-white" href="/admin">Sales team sign in</a></p>
        </div>
      </div>
      <p aria-hidden className="wordmark display">{[..."Savan"].map((c, i) => <span key={i} style={{ "--i": i } as React.CSSProperties}>{c}</span>)}</p>
    </Scroll>
  );
}
