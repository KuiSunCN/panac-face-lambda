exports.parseAndReturnFiles = function (event) {
    // express server *will* put files in "files"
    if (event.files && typeof event.files.push === 'function') {
        return event.files.map(item => item.buffer);
    } 
    // lambda custom integration *will* put full base64 encoded into 'body-json'
    var bodyBuffer = Buffer.from(event['body-json'] || event['body'], 'base64');
    // content type for lambda custom integration
    var contentType = (event.headers && event.headers['content-type'])
        ? event.headers['content-type'].split(';')[1]
        : event.params.header['content-type'];
    // boundary of multipart/form-data
    var boundary = '--' + contentType.split('boundary=')[1];
    // get every meaningful part of the multipart
    list = bodyBuffer.toString('binary').split(boundary)
        .filter(item => item.indexOf('Content-Disposition') > 0);
    return list.map((item) => {
        // significant "double return" splitter
        var pos = item.indexOf('\r\n\r\n');
        if (pos > 0) {
            var info = item.substr(0, pos);
            // significant "filename" means it's a file
            if (info.indexOf('filename') > 0) {
                return Buffer.from(item.substring(pos + 4, item.length - 2), 'binary')
            } else if (info.indexOf('name') > 0) {
                // or a field
                var name = info.substring(info.indexOf('name=') + 6, info.length - 1);
                if (!event.body || typeof event.body === 'string') {
                    event.body = {};
                }
                event.body[name] = Buffer.from(item.substring(pos + 4, item.length - 2), 'binary').toString();
            }
        }
        return null;
    }).filter(item => item);
}