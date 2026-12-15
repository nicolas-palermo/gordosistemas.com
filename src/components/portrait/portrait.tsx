import { inkBox, readGrid } from "./grid";
import { PortraitCanvas } from "./portrait-canvas";

import styles from "./portrait.module.css";

const DARK = "portrait";
const LIGHT = "portrait-light";

export const Portrait = () => {
  const box = inkBox([DARK, LIGHT]);
  return (
    <figure
      aria-label="Portrait of Nico made of letters"
      className={styles.frame}
      style={{ "--ink-cols": box.cols, "--ink-rows": box.rows }}
    >
      <PortraitCanvas
        className={styles.canvas}
        grids={{ dark: readGrid(DARK, box), light: readGrid(LIGHT, box) }}
      />
    </figure>
  );
};
