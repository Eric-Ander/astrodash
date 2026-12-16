(function () {
  var isStaging = window.location.hostname.includes('staging');
  var svgPath = isStaging ? '/favicon-staging.svg' : '/favicon.svg';

  document.getElementById('favicon').href = svgPath;

  var img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = function () {
    var canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 32, 32);

    var pngLink = document.createElement('link');
    pngLink.rel = 'icon';
    pngLink.type = 'image/png';
    pngLink.sizes = '32x32';
    pngLink.href = canvas.toDataURL('image/png');
    document.head.insertBefore(pngLink, document.getElementById('favicon'));
  };
  img.src = svgPath;
})();
