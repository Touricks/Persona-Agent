import { createTheme } from "@mui/material/styles";

export const personaTheme = createTheme({
  palette: {
    mode: "light",
    primary: {
      main: "#245b4f"
    },
    secondary: {
      main: "#6f4fa3"
    },
    background: {
      default: "#f7f7f4",
      paper: "#ffffff"
    },
    text: {
      primary: "#171a1f",
      secondary: "#495160"
    }
  },
  shape: {
    borderRadius: 8
  },
  typography: {
    fontFamily:
      'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
  },
  components: {
    MuiButton: {
      defaultProps: {
        disableElevation: true
      },
      styleOverrides: {
        root: {
          textTransform: "none"
        }
      }
    }
  }
});
