<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;

class CreateOwner extends Command
{
    protected $signature = 'bsf:create-owner';

    protected $description = 'Create the first local owner account interactively';

    public function handle(): int
    {
        if (User::query()->where('is_owner', true)->exists()) {
            $this->error('An owner account already exists.');

            return self::FAILURE;
        }

        $name = $this->ask('Owner name');
        $email = $this->ask('Owner email');
        $password = $this->secret('Password (at least 12 characters)');
        $confirmation = $this->secret('Confirm password');

        $validator = Validator::make(compact('name', 'email', 'password', 'confirmation'), [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:12', 'same:confirmation'],
        ]);

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        $owner = User::create([
            'name' => $name,
            'email' => $email,
            'password' => $password,
        ]);
        $owner->is_owner = true;
        $owner->save();

        $this->info('Owner account created.');

        return self::SUCCESS;
    }
}
