import styles from "./search-button.module.css";

// The Search button that submits a search form, shared by the home page and the results page.
export function SearchButton() {
  return (
    <button type="submit" className={styles["button"]}>
      Search
    </button>
  );
}
