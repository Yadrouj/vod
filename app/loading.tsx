import { CinemaLoader } from "@/components/cinema-loader";
import styles from "./route-loader.module.css";

export default function Loading() {
  return <main data-nosnippet="" aria-busy="true" className={styles.stage}>
    <CinemaLoader label="در حال بارگذاری صفحه · Loading" />
  </main>;
}
