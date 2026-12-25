import { BRAND_MARK } from "@/lib/brand";
import styles from "./cinema-loader.module.css";

export function CinemaLoader({label}: {label: string}) {
  return <div data-nosnippet="" className={styles.loader} role="status">
    <div aria-hidden className={styles.lens}>
      <span /><span /><span />
      <i style={{backgroundImage: "url(" + BRAND_MARK + ")"}} />
    </div>
    <span className="sr-only">{label}</span>
  </div>;
}
