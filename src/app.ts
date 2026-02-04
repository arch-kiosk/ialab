import { KioskApp } from "@arch-kiosk/kiosktsapplib";
import { nothing, unsafeCSS } from "lit";
import { html, literal } from "lit/static-html.js";
import "./kioskeasel"
// @ts-ignore
import local_css from "./styles/appstyles.sass?inline";

export class IALabApp extends KioskApp {
    static styles = unsafeCSS(local_css);

    static properties = {
        ...super.properties,
    };

    constructor() {
        super();
    }

    firstUpdated(_changedProperties: any) {
        console.log("App first updated.");
        super.firstUpdated(_changedProperties);
    }

    updated(_changedProperties: any) {
        super.updated(_changedProperties);
    }

    disconnectedCallback() {
        // if (this._intersectionObserver)
        //     this._intersectionObserver.disconnect()
    }

    apiConnected() {
        console.log("api is connected");
    }

    protected renderToolbar() {
        return html`
            <div class="toolbar">
            </div>    
            <div id="marker-below-toolbar" class="invisible-marker"></div>`


    }
    renderApp() {
        return html`
            <div>
                <kiosk-easel>
                    
                </kiosk-easel>
            </div>
        `
    }


    // apiRender is only called once the api is connected.
    apiRender() {
        let dev = html``;
        // @ts-ignore
        if (import.meta.env.DEV) {
            dev = html`
                <div>
                    <div class="logged-in-message">logged in! Api is at ${this.apiContext.getApiUrl()}</div>
                        <span class="dev-open-identifier"
                              data-identifier="LA"
                              data-table-name="unit"
                              data-field-name="arch-context"
                        <span class="dev-open-identifier"
                              data-identifier="D"
                              data-table-name="unit"
                              data-field-name="arch-context"
                        <span class="dev-open-identifier"
                              data-identifier="PVD"
                              data-table-name="site"
                              data-field-name="arch-context"
                    </div>
                </div>`;
        }
        let toolbar = this.renderToolbar();
        const app = this.renderApp()
        return html`${dev}${toolbar}${app}`;
    }
}

window.customElements.define("ialab-app", IALabApp);
