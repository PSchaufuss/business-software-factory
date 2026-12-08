<!doctype html>
<html lang="da">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <title>@yield('title', 'Business Software Factory')</title>
    <style>
        :root { font-family: system-ui, sans-serif; color: #17243b; background: #f3f6fa; line-height: 1.5; }
        * { box-sizing: border-box; }
        body { margin: 0; }
        a { color: #164fa3; }
        header { background: #132d51; color: white; padding: 1.15rem max(1.25rem, calc((100vw - 980px)/2)); }
        header a { color: white; text-decoration: none; font-weight: 700; }
        main { max-width: 980px; margin: 2rem auto; padding: 0 1.25rem 3rem; }
        .card { background: white; border: 1px solid #dce4ee; border-radius: 12px; padding: clamp(1.2rem, 3vw, 2rem); margin: 1.2rem 0; box-shadow: 0 3px 14px #15325a0b; }
        h1, h2 { line-height: 1.2; }
        h1 { font-size: clamp(1.8rem, 3.8vw, 2.5rem); margin-bottom: .6rem; }
        h2 { font-size: 1.25rem; margin-top: 0; }
        p.muted, small { color: #52657e; }
        fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
        legend { font-weight: 700; font-size: 1.12rem; margin-bottom: .35rem; }
        .choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: .65rem; margin-top: 1rem; }
        .choice { display: flex; align-items: flex-start; gap: .65rem; padding: .8rem; border: 1px solid #cad6e5; border-radius: 8px; cursor: pointer; }
        .choice:has(input:checked) { border-color: #1d5eaa; background: #eef5ff; }
        input[type=checkbox], input[type=radio] { margin-top: .2rem; accent-color: #1d5eaa; }
        input[type=text], input[type=email], input[type=tel], input[type=password], textarea { width: 100%; padding: .75rem; border: 1px solid #aebdd0; border-radius: 7px; font: inherit; }
        input:focus, textarea:focus, button:focus, a:focus { outline: 3px solid #80b8ff; outline-offset: 2px; }
        .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(245px, 1fr)); gap: 1rem; }
        .field label { display: block; font-weight: 600; margin-bottom: .35rem; }
        .field small { display: block; margin-top: .3rem; }
        .error { color: #a52626; font-weight: 600; margin-top: .45rem; }
        .alert { padding: .85rem 1rem; border-radius: 8px; background: #e6f4ea; color: #19552b; }
        button, .button { display: inline-block; border: 0; border-radius: 7px; background: #1756a4; color: white; font: inherit; font-weight: 700; padding: .85rem 1.3rem; cursor: pointer; text-decoration: none; }
        button.danger { background: #a52626; }
        .actions { display: flex; gap: .8rem; align-items: center; flex-wrap: wrap; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: .8rem; border-bottom: 1px solid #dce4ee; text-align: left; vertical-align: top; }
        .table-wrap { overflow-x: auto; }
        dl { display: grid; grid-template-columns: 190px 1fr; gap: .8rem 1rem; }
        dt { font-weight: 700; }
        dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
        @media (max-width: 600px) { dl { grid-template-columns: 1fr; gap: .2rem; } dd { margin-bottom: .8rem; } }
    </style>
</head>
<body>
    <header><a href="{{ route('inquiries.create') }}">Business Software Factory</a></header>
    <main>@yield('content')</main>
</body>
</html>
