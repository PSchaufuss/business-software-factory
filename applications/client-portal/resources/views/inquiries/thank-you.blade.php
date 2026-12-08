@extends('layouts.portal')

@section('title', 'Tak for forespørgslen · Business Software Factory')

@section('content')
<div class="card">
    <h1>Tak for jeres forespørgsel</h1>
    <p>Jeres svar er gemt i denne lokale demonstration.</p>
    <p>I en færdig løsning vil næste skridt være en gennemgang og et tilbud eller en afklaring inden for fem hverdage. Denne prototype sender endnu ikke beskeder eller tilbud.</p>
    <a class="button" href="{{ route('inquiries.create') }}">Tilbage til formularen</a>
</div>
@endsection
