<?php

namespace App\Http\Controllers;

use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;
use Illuminate\View\View;

class OwnerSessionController extends Controller
{
    public function create(): View
    {
        return view('owner.login');
    }

    public function store(Request $request): RedirectResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
        ]);

        if (! Auth::attempt($credentials)) {
            throw ValidationException::withMessages(['email' => 'The credentials were not accepted.']);
        }

        if (! $request->user()->is_owner) {
            Auth::logout();
            throw ValidationException::withMessages(['email' => 'The credentials were not accepted.']);
        }

        $request->session()->regenerate();

        return redirect()->intended(route('owner.inquiries.index'));
    }

    public function destroy(Request $request): RedirectResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('owner.login');
    }
}
