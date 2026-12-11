import {
	DEFAULT_THEME,
	getTheme,
	THEME_STORAGE_KEY,
	type ThemeDefinition,
	type ThemeId,
} from "@ui/themes/registry";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useState,
} from "react";

interface ThemeContextValue {
	theme: ThemeDefinition;
	setTheme: (id: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Set `data-theme` and `data-appearance` on an element (the `<html>` element by default). */
export function applyTheme(
	id: string,
	root: HTMLElement = document.documentElement,
) {
	const theme = getTheme(id);
	root.dataset.theme = theme.id;
	root.dataset.appearance = theme.appearance;
	root.classList.toggle("dark", theme.appearance === "dark");
}

function readStoredTheme(storageKey: string): ThemeId {
	try {
		return getTheme(localStorage.getItem(storageKey) ?? DEFAULT_THEME)
			.id as ThemeId;
	} catch {
		return DEFAULT_THEME;
	}
}

export interface ThemeProviderProps {
	children: React.ReactNode;
	/** Start on this theme instead of the stored one. */
	defaultTheme?: ThemeId;
	/** localStorage key. Pass `null` to not persist. */
	storageKey?: string | null;
}

/** Applies the active theme to `<html>` and remembers it. */
export function ThemeProvider({
	children,
	defaultTheme,
	storageKey = THEME_STORAGE_KEY,
}: ThemeProviderProps) {
	const [themeId, setThemeId] = useState<ThemeId>(
		() =>
			defaultTheme ??
			(storageKey ? readStoredTheme(storageKey) : DEFAULT_THEME),
	);

	useEffect(() => {
		applyTheme(themeId);
		if (!storageKey) return;
		try {
			localStorage.setItem(storageKey, themeId);
		} catch {
			/* storage unavailable: the theme still applies for this session */
		}
	}, [themeId, storageKey]);

	const setTheme = useCallback((id: ThemeId) => setThemeId(id), []);

	return (
		<ThemeContext.Provider value={{ theme: getTheme(themeId), setTheme }}>
			{children}
		</ThemeContext.Provider>
	);
}

// oxlint-disable-next-line react/only-export-components
export function useTheme() {
	const ctx = useContext(ThemeContext);
	if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
	return ctx;
}
