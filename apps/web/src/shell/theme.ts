// MUI theme tokens for the PersonaMemory operational shell.

import { createTheme } from "@mui/material/styles";

export const shellTheme = createTheme({
  palette: {
    mode: "dark",
    background: {
      default: "#05070f",
      paper: "#0b1020"
    },
    primary: {
      main: "#5c8cff",
      dark: "#2f5fd8",
      light: "#a9c0ff"
    },
    secondary: {
      main: "#ff7aa8",
      dark: "#d24f7d",
      light: "#ffc4d7"
    },
    warning: {
      main: "#f2bf5e"
    },
    success: {
      main: "#50d69f"
    },
    text: {
      primary: "#f4f7fb",
      secondary: "#a8b3c7"
    },
    divider: "rgba(173, 188, 214, 0.2)"
  },
  shape: {
    borderRadius: 8
  },
  typography: {
    fontFamily:
      'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    h1: {
      fontSize: "2rem",
      lineHeight: 1.2,
      fontWeight: 700,
      letterSpacing: 0
    },
    h2: {
      fontSize: "1.4rem",
      lineHeight: 1.25,
      fontWeight: 700,
      letterSpacing: 0
    },
    h3: {
      fontSize: "1.1rem",
      lineHeight: 1.3,
      fontWeight: 700,
      letterSpacing: 0
    },
    button: {
      textTransform: "none",
      letterSpacing: 0,
      fontWeight: 700
    }
  },
  components: {
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          border: "1px solid rgba(173, 188, 214, 0.2)",
          backgroundImage: "none",
          boxShadow: "0 18px 50px rgba(0, 0, 0, 0.28)"
        }
      }
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 8
        }
      }
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          fontWeight: 700
        }
      }
    }
  }
});
