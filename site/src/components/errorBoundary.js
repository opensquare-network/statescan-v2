import { Component } from "react";
import { reportClientError } from "../services/reportClientError";

export default class ErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    reportClientError(error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <main role="alert">
          <h1>Something went wrong</h1>
          <button onClick={() => window.location.reload()}>Reload page</button>
        </main>
      );
    }
    return this.props.children;
  }
}
