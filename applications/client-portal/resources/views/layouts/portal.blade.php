<!doctype html>
<html lang="da">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>@yield('title', 'Business Software Factory')</title>
    <style>
        :root { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #17283b; background: #27394b; line-height: 1.5; }
        * { box-sizing: border-box; }
        body { margin: 0; min-height: 100vh; background: radial-gradient(circle at 85% 0, #3e6170 0, transparent 34rem), linear-gradient(145deg, #25394c, #34475b); }
        a { color: #087c86; text-underline-offset: .2em; }
        header { padding: 1.15rem max(1.25rem, calc((100vw - 860px)/2)); border-bottom: 1px solid #ffffff20; }
        header a { color: white; text-decoration: none; font-weight: 750; letter-spacing: -.02em; }
        main { max-width: 860px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
        main > h1, .actions h1 { color: white; }
        .page-intro { color: white; margin-bottom: 1.5rem; }
        .page-intro h1 { margin: .3rem 0 .45rem; color: white; }
        .page-intro p { margin: 0; max-width: 620px; color: #d7e4ea; }
        .eyebrow { color: #a7e4dc; font-size: .76rem; text-transform: uppercase; letter-spacing: .16em; font-weight: 800; }
        .steps { display: flex; gap: .5rem; flex-wrap: wrap; margin-bottom: 1.2rem; }
        .steps > * { color: #e2edf0; text-decoration: none; padding: .5rem .85rem; border-radius: 100px; border: 1px solid #ffffff50; font-size: .9rem; }
        .steps .current { background: white; border-color: white; color: #173c4a; font-weight: 750; }
        .card { background: #fff; border: 1px solid #dfe7ea; border-radius: 16px; padding: clamp(1.3rem, 3.5vw, 2.4rem); margin: 1rem 0; box-shadow: 0 16px 40px #10263738; }
        .form-card { padding-top: .5rem; }
        .form-section { padding: 1.5rem 0; border-bottom: 1px solid #e4ebee; }
        .form-section:last-of-type { border-bottom: 0; }
        h1, h2 { line-height: 1.2; letter-spacing: -.035em; }
        h1 { font-size: clamp(1.9rem, 4vw, 2.75rem); margin-bottom: .6rem; }
        h2 { font-size: 1.22rem; margin: 0 0 .4rem; }
        p.muted, small, .hint { color: #5a7080; }
        .hint { margin: .25rem 0 .85rem; font-size: .94rem; }
        fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
        legend, .question-label { font-weight: 750; font-size: 1.16rem; }
        .question-label { display: block; margin-bottom: .6rem; }
        .choice-list { display: flex; flex-direction: column; }
        .choice-row { border-bottom: 1px solid #e8edef; }
        .choice-row:last-child { border-bottom: 0; }
        .choice-row > label { display: flex; align-items: flex-start; gap: .8rem; padding: .7rem .2rem; cursor: pointer; }
        .choice-row > label:hover { color: #096f78; }
        .choice-row > label span { flex: 1; }
        .choice-row:has(input:checked) > label { color: #0c6671; font-weight: 650; }
        .other-field { display: none; padding: 0 .2rem 1rem 2rem; }
        .choice-row:has(> label input:checked) .other-field { display: block; }
        .other-field label, .field-label { display: block; font-size: .9rem; font-weight: 650; margin-bottom: .3rem; }
        input[type=checkbox], input[type=radio] { margin-top: .27rem; width: 1.1rem; height: 1.1rem; accent-color: #087c86; }
        input[type=text], input[type=email], input[type=tel], input[type=password], textarea { width: 100%; padding: .72rem .8rem; border: 1px solid #b6c8cf; border-radius: 8px; background: #fbfdfd; color: #17283b; font: inherit; }
        textarea { resize: vertical; }
        input:focus, textarea:focus, button:focus, a:focus { outline: 3px solid #75c4c6; outline-offset: 2px; }
        .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(245px, 1fr)); gap: 1rem; margin-top: 1rem; }
        .field label { display: block; font-weight: 650; margin-bottom: .3rem; }
        .error, .error-summary { color: #a32335; font-weight: 650; margin: .45rem 0; }
        .error-summary { padding: .8rem 1rem; background: #fff0f2; border-radius: 8px; }
        .alert { padding: .85rem 1rem; border-radius: 8px; background: #e6f4ea; color: #19552b; }
        button, .button { display: inline-block; border: 0; border-radius: 8px; background: #087c86; color: white; font: inherit; font-weight: 750; padding: .78rem 1.25rem; cursor: pointer; text-decoration: none; }
        button:hover, .button:hover { background: #075e69; color: white; }
        button.danger { background: #a52626; }
        .form-actions { display: flex; align-items: center; justify-content: flex-end; gap: 1.2rem; padding-top: 1.2rem; }
        .actions { display: flex; gap: .8rem; align-items: center; flex-wrap: wrap; }
        .review-card dl { margin-bottom: 1.5rem; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: .8rem; border-bottom: 1px solid #dce4ee; text-align: left; vertical-align: top; }
        .table-wrap { overflow-x: auto; }
        dl { display: grid; grid-template-columns: 190px 1fr; gap: .8rem 1rem; }
        dt { font-weight: 700; }
        dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
        @media (max-width: 600px) { main { padding-top: 1.3rem; } .steps > * { font-size: .8rem; padding: .4rem .6rem; } dl { grid-template-columns: 1fr; gap: .2rem; } dd { margin-bottom: .8rem; } }
    </style>
</head>
<body>
    <header><a href="{{ route('inquiries.create') }}">Business Software Factory</a></header>
    <main>@yield('content')</main>
    <script>
        document.querySelectorAll('.choice-row').forEach(row => {
            const option = row.querySelector('input[type="checkbox"], input[type="radio"]');
            const detail = row.querySelector('.other-field input');
            if (detail) detail.disabled = !option.checked;
            option.addEventListener('change', () => {
                if (detail) detail.disabled = !option.checked;
                if (option.type === 'checkbox' && option.checked) {
                    const group = document.querySelectorAll('input[type="checkbox"][name="' + option.name + '"]');
                    group.forEach(peer => {
                        if (peer !== option && (option.value === 'not_sure' || peer.value === 'not_sure')) {
                            peer.checked = false;
                            const peerDetail = peer.closest('.choice-row').querySelector('.other-field input');
                            if (peerDetail) peerDetail.disabled = true;
                        }
                    });
                }
            });
        });
    </script>
</body>
</html>
