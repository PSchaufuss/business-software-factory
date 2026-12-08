@extends('layouts.portal')

@section('title', 'Inquiries · Business Software Factory')

@section('content')
<div class="actions"><h1>Inquiries</h1><form action="{{ route('owner.logout') }}" method="post">@csrf<button type="submit">Sign out</button></form></div>
@if(session('status'))<p class="alert" role="status">{{ session('status') }}</p>@endif
<div class="card table-wrap">
    @if($inquiries->isEmpty())
        <p>No inquiries have been saved.</p>
    @else
        <table>
            <thead><tr><th>Submitted</th><th>Business</th><th>Contact</th><th></th></tr></thead>
            <tbody>
                @foreach($inquiries as $inquiry)
                    <tr><td>{{ $inquiry->created_at->format('Y-m-d H:i') }}</td><td>{{ $inquiry->business_name }}</td><td>{{ $inquiry->contact_name }}</td><td><a href="{{ route('owner.inquiries.show', $inquiry) }}">View answers</a></td></tr>
                @endforeach
            </tbody>
        </table>
        {{ $inquiries->links() }}
    @endif
</div>
@endsection
