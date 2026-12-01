import { AxiosInstance } from 'axios';
import curlirize from 'axios-curlirize';
import { parse } from 'url';

import { Logger } from '../logger';

interface CurlResult {
    command: string;
    object: any;
}
export function addCurlLogging(transport: AxiosInstance): void {
    curlirize(transport, (result: CurlResult, err: any) => {
        let { command } = result;
        command = command.replace('-H "Accept-Encoding:gzip, deflate" ', '');
        if (!err) {
            Logger.debug('-'.repeat(70));
            Logger.debug(command);
            Logger.debug('-'.repeat(70));
        }
    });
}

/*
 * Jira has changed how to access avatars and attachements but doesn't trust themselves to not send the wrong URL.
 * https://community.developer.atlassian.com/t/updated-uris-for-avatars-attachments-and-attachment-thumbnails/53483
 */
export function rewriteSecureImageRequests(transport: AxiosInstance): void {
    transport.interceptors.request.use(
        function (config) {
            if (config.url?.includes('secure/attachment') || config.url?.includes('secure/thumbnail')) {
                config.url = urlForAttachmentAndThumbnail(config.url);
            } else if (config.url?.includes('secure/viewavatar') || config.url?.includes('secure/projectavatar')) {
                config.url = urlForAvatar(config.url);
            }
            return config;
        },
        function (error) {
            // Do something with request error
            return Promise.reject(error);
        },
    );
}

function urlForAttachmentAndThumbnail(url: string): string {
    Logger.debug(`re-writing url: ${url}`);
    const components = url.split('/');
    const imgType = components[7];
    const newPathComponent = imgType === 'attachment' ? 'content' : 'thumbnail';
    const fileId = components[8];
    if (!fileId) {
        Logger.warn(`Can't re-write image URL: ${url}`);
        return url;
    }
    const baseUrl = components.slice(0, 6).join('/');
    const newUrl = `${baseUrl}/rest/api/2/attachment/${newPathComponent}/${fileId}`;
    Logger.debug(`url is now ${newUrl}`);
    return newUrl;
}

function urlForAvatar(url: string): string {
    Logger.debug(`re-writing url: ${url}`);
    const urlComponents = parse(url, true);
    const query = urlComponents.query;
    const avatarId = query['avatarId'];
    const pathname = urlComponents.pathname;
    const imgType = pathname?.split('/')[2];
    if (!imgType) {
        Logger.warn(`Can't re-write image URL: ${url}`);
        return url;
    }
    const newPathComponent = imgType === 'viewavatar' ? 'issuetype' : 'project';
    const newUrl = `${urlComponents.protocol}//${urlComponents.host}/rest/api/3/universal_avatar/view/type/${newPathComponent}/avatar/${avatarId}`;
    Logger.debug(`url is now ${newUrl}`);
    return newUrl;
}

const TransientNetworkErrorCodes = new Set(['EPROTO', 'ECONNRESET', 'EPIPE']);
const TransientTlsMessage = /bad record mac|bad record type|decryption failed|wrong version number|SSL routines/i;
const RetryCountKey = '__atlascodeTransientRetryCount';

/**
 * True for errors where the connection itself broke (no HTTP response at all), e.g. a TLS record
 * corrupted in transit by a proxy/firewall ("decryption failed or bad record mac",
 * "tls13_validate_record_header:bad record type") or a reset socket. These are safe to retry for
 * idempotent requests because the server never answered.
 */
export function isTransientNetworkError(error: any): boolean {
    if (!error || error.response) {
        return false;
    }
    const code: string | undefined = error.code ?? error.cause?.code;
    if (code && (TransientNetworkErrorCodes.has(code) || code.startsWith('ERR_SSL_'))) {
        return true;
    }
    const message = `${error.message ?? ''} ${error.cause?.message ?? ''}`;
    return TransientTlsMessage.test(message);
}

/**
 * Retries GET/HEAD requests that failed with a transient connection/TLS error, with a short backoff.
 */
export function addTransientNetworkErrorRetry(
    transport: AxiosInstance,
    maxRetries: number = 2,
    baseDelayMs: number = 250,
): void {
    transport.interceptors.response.use(undefined, async (error: any) => {
        const config = error?.config;
        const method = (config?.method ?? 'get').toLowerCase();
        if (!config || (method !== 'get' && method !== 'head') || !isTransientNetworkError(error)) {
            return Promise.reject(error);
        }

        const attempt: number = config[RetryCountKey] ?? 0;
        if (attempt >= maxRetries) {
            return Promise.reject(error);
        }
        config[RetryCountKey] = attempt + 1;

        Logger.debug(`Retrying ${method.toUpperCase()} ${config.url} after transient network error: ${error.message}`);
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * (attempt + 1)));
        return transport.request(config);
    });
}
