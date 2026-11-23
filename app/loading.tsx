import { BRAND_MARK } from "@/lib/brand";
import styles from "./route-loader.module.css";

export default function Loading() {
  return <main data-nosnippet="" aria-busy="true" className={styles.stage}>
    <div role="status" className={styles.loader}>
      <img src={BRAND_MARK} height="48" width="48" alt="" />
      <span aria-hidden="true" className={styles.track}><i/></span>
      <span className="sr-only">در حال بارگذاری صفحه</span>
    </div>
  </main>;
}
